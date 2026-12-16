package events

import (
	"context"
	"reflect"
	"sort"
	"strings"
	"time"

	"geoatlas/internal/mapagg"
	"geoatlas/internal/mapsearch"
	"geoatlas/internal/model"
)

// GetMapInput — параметры построения карты.
type GetMapInput struct {
	TimeRange     model.TimeRange
	Limit         int
	GroupBy       string // ip|subnet|city|country|continent|city_country
	SubnetMask    int    // group_by=subnet: prefix length 8–32 (default 24)
	Filter        string // all|allowed|blocked
	Country       string
	Query         string
	RepCategories []string
	RepLists      []string
	RepSide       string // any|src|dst|both
	DataSource    string // live|backup — table scope выбирает репозиторий
	Timeout       time.Duration
}

// MapScanQuery — параметры скана агрегатов карты (LIMIT после action/country/q).
type MapScanQuery struct {
	GroupBy    string
	SubnetMask int
	Limit      int
	Filter     string
	Country    string
	Query      string
	DataSource string // live|backup
}

const mapScanHardMax = 50000

// GetMapResult — результат для HTTP/API слоя.
type GetMapResult struct {
	Lines            []model.Line
	Points           map[string]model.Node
	RawPairs         int
	SkippedNoGeo     int
	Source           string
	GroupBy          string
	Filter           string
	Country          string
	Query            string
	ReputationFacets map[string][]string
	Period           string
	Amount           int
	From             time.Time
	To               time.Time
}

// Service — application use cases для карты/events.
type Service struct {
	traffic    TrafficRepository
	geo        GeoLookuper
	reputation ReputationLookuper
	enterprise EnterpriseNetLister
}

func New(traffic TrafficRepository, geo GeoLookuper, reputation ReputationLookuper) *Service {
	return &Service{traffic: traffic, geo: geo, reputation: reputation}
}

// SetEnterpriseNets подключает список сетей предприятия для groupBy=city_country.
func (s *Service) SetEnterpriseNets(l EnterpriseNetLister) {
	if s == nil {
		return
	}
	s.enterprise = l
}

// GetMap строит линии/узлы: сначала pre-agg geo edges, иначе live IP + GeoIP.
func (s *Service) GetMap(ctx context.Context, in GetMapInput) (GetMapResult, error) {
	groupBy := normalizeGroupBy(in.GroupBy)
	filter := normalizeFilter(in.Filter)
	country := mapsearch.SanitizeMapCountry(in.Country)
	queryText := mapsearch.SanitizeMapQuery(in.Query)
	out := GetMapResult{
		GroupBy: groupBy,
		Filter:  filter,
		Country: country,
		Query:   queryText,
		Period:  in.TimeRange.Mode,
		Amount:  in.TimeRange.Amount,
		From:    in.TimeRange.From,
		To:      in.TimeRange.To,
		Points:  map[string]model.Node{},
		Source:  "ip",
	}

	scanLimit := in.Limit
	repActive := groupBy == "ip" && (len(in.RepCategories) > 0 || len(in.RepLists) > 0)
	if repActive && scanLimit < mapScanHardMax {
		scanLimit = mapScanHardMax
	}

	// city_country: скан на уровне IP, свёртка city|country — в Go по enterprise_nets.
	scanGroupBy := groupBy
	if groupBy == "city_country" {
		scanGroupBy = "ip"
	}

	subnetMask := in.SubnetMask
	if groupBy == "subnet" {
		subnetMask = normalizeSubnetMask(subnetMask)
	} else {
		subnetMask = 0
	}

	scan, err := s.traffic.ScanMapAggs(ctx, in.TimeRange, MapScanQuery{
		GroupBy:    scanGroupBy,
		SubnetMask: subnetMask,
		Limit:      scanLimit,
		Filter:     filter,
		Country:    country,
		Query:      queryText,
		DataSource: in.DataSource,
	}, in.Timeout)
	if err != nil {
		return GetMapResult{}, err
	}

	var enterprise *mapagg.EnterpriseIndex
	if groupBy == "city_country" {
		enterprise = loadEnterpriseIndex(ctx, s.enterprise)
	}

	if groupBy == "city_country" {
		raws := scan.Raws
		if len(raws) == 0 && len(scan.GeoEdges) > 0 {
			raws = geoEdgesAsIPRaws(scan.GeoEdges)
		}
		out.RawPairs = len(raws)
		out.Lines, out.Points, out.SkippedNoGeo = buildMapFromIPRaws(raws, s.geo, groupBy, subnetMask, enterprise)
		out.Source = scan.Source
	} else if len(scan.GeoEdges) > 0 {
		lines, points, skipped := mapagg.BuildMapFromGeoEdges(scan.GeoEdges)
		out.Lines = lines
		out.Points = points
		out.SkippedNoGeo = skipped
		out.RawPairs = len(scan.GeoEdges)
		out.Source = scan.Source
	} else if len(scan.Raws) > 0 {
		out.RawPairs = len(scan.Raws)
		out.Lines, out.Points, out.SkippedNoGeo = buildMapFromIPRaws(scan.Raws, s.geo, groupBy, subnetMask, nil)
		out.Source = scan.Source
	}

	if out.Points == nil {
		out.Points = map[string]model.Node{}
	}
	if groupBy == "ip" {
		enrichMapReputation(out.Lines, out.Points, s.reputation)
		out.ReputationFacets = collectReputationFacets(out.Lines)
		if repActive {
			out.Lines = filterLinesByReputation(out.Lines, in.RepCategories, in.RepLists, in.RepSide)
			out.Points = prunePoints(out.Points, out.Lines)
			if in.Limit > 0 && len(out.Lines) > in.Limit {
				out.Lines = trimLinesByCount(out.Lines, in.Limit)
				out.Points = prunePoints(out.Points, out.Lines)
			}
		}
	}
	return out, nil
}

// reputationLookuperNil — true для nil interface и typed-nil (*T)(nil) в interface.
// Обычный `rep == nil` typed-nil не ловит → Lookup паникует на promoted-методах.
func reputationLookuperNil(rep ReputationLookuper) bool {
	if rep == nil {
		return true
	}
	v := reflect.ValueOf(rep)
	switch v.Kind() {
	case reflect.Pointer, reflect.Interface, reflect.Map, reflect.Slice, reflect.Func, reflect.Chan:
		return v.IsNil()
	default:
		return false
	}
}

func enrichMapReputation(lines []model.Line, points map[string]model.Node, rep ReputationLookuper) {
	if reputationLookuperNil(rep) {
		return
	}
	cache := map[string][]model.ReputationHit{}
	lookup := func(ip string) []model.ReputationHit {
		if ip == "" {
			return nil
		}
		if h, ok := cache[ip]; ok {
			return h
		}
		h := rep.Lookup(ip)
		cache[ip] = h
		return h
	}
	for i := range lines {
		lines[i].SrcReputation = lookup(lines[i].Src)
		lines[i].DstReputation = lookup(lines[i].Dst)
	}
	for k, n := range points {
		n.Reputation = lookup(k)
		points[k] = n
	}
}

func collectReputationFacets(lines []model.Line) map[string][]string {
	sets := map[string]map[string]struct{}{}
	add := func(hits []model.ReputationHit) {
		for _, h := range hits {
			if h.Category == "" {
				continue
			}
			if sets[h.Category] == nil {
				sets[h.Category] = map[string]struct{}{}
			}
			if h.List != "" {
				sets[h.Category][h.List] = struct{}{}
			}
		}
	}
	for _, ln := range lines {
		add(ln.SrcReputation)
		add(ln.DstReputation)
	}
	out := make(map[string][]string, len(sets))
	for cat, lists := range sets {
		arr := make([]string, 0, len(lists))
		for l := range lists {
			arr = append(arr, l)
		}
		sort.Strings(arr)
		out[cat] = arr
	}
	return out
}

func hitsMatch(hits []model.ReputationHit, cats, lists map[string]struct{}) bool {
	if len(hits) == 0 {
		return false
	}
	if len(cats) == 0 && len(lists) == 0 {
		return true
	}
	for _, h := range hits {
		if _, ok := lists[h.List]; ok && h.List != "" {
			return true
		}
		if _, ok := cats[h.Category]; ok && h.Category != "" {
			return true
		}
	}
	return false
}

func filterLinesByReputation(lines []model.Line, categories, lists []string, side string) []model.Line {
	cats := toSet(categories)
	listSet := toSet(lists)
	if len(cats) == 0 && len(listSet) == 0 {
		return lines
	}
	out := make([]model.Line, 0, len(lines))
	for _, ln := range lines {
		srcOK := hitsMatch(ln.SrcReputation, cats, listSet)
		dstOK := hitsMatch(ln.DstReputation, cats, listSet)
		ok := false
		switch strings.ToLower(strings.TrimSpace(side)) {
		case "src":
			ok = srcOK
		case "dst":
			ok = dstOK
		case "both":
			ok = srcOK && dstOK
		default:
			ok = srcOK || dstOK
		}
		if ok {
			out = append(out, ln)
		}
	}
	return out
}

func toSet(vals []string) map[string]struct{} {
	out := map[string]struct{}{}
	for _, v := range vals {
		v = strings.TrimSpace(v)
		if v != "" {
			out[v] = struct{}{}
		}
	}
	return out
}

func prunePoints(points map[string]model.Node, lines []model.Line) map[string]model.Node {
	keep := map[string]struct{}{}
	for _, ln := range lines {
		keep[ln.Src] = struct{}{}
		keep[ln.Dst] = struct{}{}
	}
	out := make(map[string]model.Node, len(keep))
	for k := range keep {
		if n, ok := points[k]; ok {
			out[k] = n
		}
	}
	return out
}

func trimLinesByCount(lines []model.Line, limit int) []model.Line {
	if limit <= 0 || len(lines) <= limit {
		return lines
	}
	sorted := append([]model.Line(nil), lines...)
	sort.Slice(sorted, func(i, j int) bool {
		if sorted[i].Count == sorted[j].Count {
			if sorted[i].Src == sorted[j].Src {
				return sorted[i].Dst < sorted[j].Dst
			}
			return sorted[i].Src < sorted[j].Src
		}
		return sorted[i].Count > sorted[j].Count
	})
	return sorted[:limit]
}

func normalizeGroupBy(v string) string {
	switch v {
	case "ip", "subnet", "country", "city", "continent", "city_country":
		return v
	default:
		return "city"
	}
}

func normalizeFilter(v string) string {
	switch v {
	case "allowed", "blocked":
		return v
	default:
		return "all"
	}
}

func loadEnterpriseIndex(ctx context.Context, lister EnterpriseNetLister) *mapagg.EnterpriseIndex {
	if lister == nil {
		return mapagg.NewEnterpriseIndex(nil)
	}
	nets, err := lister.ListEnterpriseNets(ctx)
	if err != nil || len(nets) == 0 {
		return mapagg.NewEnterpriseIndex(nil)
	}
	return mapagg.NewEnterpriseIndex(nets)
}

// geoEdgesAsIPRaws — IP-рёбра из CH (SrcKey/DstKey = IP) → RawAgg для hybrid-свёртки.
func geoEdgesAsIPRaws(edges []model.GeoEdgeAgg) []model.RawAgg {
	raws := make([]model.RawAgg, 0, len(edges))
	for _, e := range edges {
		raws = append(raws, model.RawAgg{
			SrcIP: e.SrcKey, DstIP: e.DstKey,
			Count: e.Count, BlockedCnt: e.BlockedCnt, AllowedCnt: e.AllowedCnt,
			LastAction: e.LastAction, Rule: e.Rule, Proto: e.Proto,
			SrcPort: e.SrcPort, DstPort: e.DstPort, Device: e.Device,
			SrcZone: e.SrcZone, DstZone: e.DstZone,
			SrcCountry: e.SrcCountry, DstCountry: e.DstCountry,
			SrcCity: e.SrcCity, DstCity: e.DstCity,
			SrcLat: e.SrcLat, SrcLon: e.SrcLon, DstLat: e.DstLat, DstLon: e.DstLon,
			BytesSent: e.BytesSent, BytesRecv: e.BytesRecv,
			PacketsSent: e.PacketsSent, PacketsRecv: e.PacketsRecv,
		})
	}
	return raws
}

func normalizeSubnetMask(bits int) int {
	if bits < 8 || bits > 32 {
		return 24
	}
	return bits
}

func buildMapFromIPRaws(raws []model.RawAgg, geo mapagg.GeoLookuper, groupBy string, subnetMask int, enterprise *mapagg.EnterpriseIndex) ([]model.Line, map[string]model.Node, int) {
	edgesMap := make(map[string]*mapagg.EdgeAgg)
	srcCache := make(map[string]model.GroupMeta)
	dstCache := make(map[string]model.GroupMeta)

	resolveMeta := func(ip string, hint mapagg.LogGeoHint) model.GroupMeta {
		if groupBy == "city_country" {
			hit, ok := enterprise.Lookup(ip)
			if ok {
				if strings.TrimSpace(hint.City) == "" && hit.City != "" {
					hint.City = hit.City
				}
				if strings.TrimSpace(hint.Country) == "" && hit.Country != "" {
					hint.Country = hit.Country
				}
				return mapagg.IPGroupMetaHybrid(geo, ip, true, hint)
			}
			return mapagg.IPGroupMetaHybrid(geo, ip, false, hint)
		}
		return mapagg.IPGroupMetaHintedMask(geo, ip, groupBy, hint, subnetMask)
	}

	metaFor := func(ip string, hint mapagg.LogGeoHint, cache map[string]model.GroupMeta) model.GroupMeta {
		if m, ok := cache[ip]; ok {
			if m.Valid {
				return m
			}
			m2 := resolveMeta(ip, hint)
			if m2.Valid {
				cache[ip] = m2
				return m2
			}
			return m
		}
		m := resolveMeta(ip, hint)
		cache[ip] = m
		return m
	}

	for _, row := range raws {
		s := metaFor(row.SrcIP, mapagg.LogGeoHint{
			Lat: row.SrcLat, Lon: row.SrcLon, City: row.SrcCity, Country: row.SrcCountry,
		}, srcCache)
		d := metaFor(row.DstIP, mapagg.LogGeoHint{
			Lat: row.DstLat, Lon: row.DstLon, City: row.DstCity, Country: row.DstCountry,
		}, dstCache)
		if !s.Valid || !d.Valid {
			continue
		}
		key := s.Key + "→" + d.Key
		edge, ok := edgesMap[key]
		if !ok {
			edge = &mapagg.EdgeAgg{}
			edgesMap[key] = edge
		}
		edge.Add(row, s, d)
	}

	lines := make([]model.Line, 0, len(edgesMap))
	active := make(map[string]struct{})
	skippedNoGeo := 0
	for _, e := range edgesMap {
		if e.CoordWeight == 0 {
			skippedNoGeo++
			continue
		}
		for _, ln := range e.ToLines() {
			lines = append(lines, ln)
			active[ln.Src] = struct{}{}
			active[ln.Dst] = struct{}{}
		}
	}

	nodeMap := make(map[string]*mapagg.NodeAgg)
	for _, row := range raws {
		s := metaFor(row.SrcIP, mapagg.LogGeoHint{
			Lat: row.SrcLat, Lon: row.SrcLon, City: row.SrcCity, Country: row.SrcCountry,
		}, srcCache)
		d := metaFor(row.DstIP, mapagg.LogGeoHint{
			Lat: row.DstLat, Lon: row.DstLon, City: row.DstCity, Country: row.DstCountry,
		}, dstCache)

		if _, ok := active[s.Key]; ok {
			n, ex := nodeMap[s.Key]
			if !ex {
				n = &mapagg.NodeAgg{}
				nodeMap[s.Key] = n
			}
			n.Add(s, row.Count)
		}
		if _, ok := active[d.Key]; ok {
			n, ex := nodeMap[d.Key]
			if !ex {
				n = &mapagg.NodeAgg{}
				nodeMap[d.Key] = n
			}
			n.Add(d, row.Count)
		}
	}

	points := make(map[string]model.Node, len(nodeMap))
	for k, n := range nodeMap {
		points[k] = n.ToNode()
	}
	return lines, points, skippedNoGeo
}
