package parsetest

import (
	"bufio"
	"io"
	"strings"

	"geoatlas/internal/mapagg"
	"geoatlas/internal/parser"
)

const MaxLines = 200 // защита от вставки огромного файла в тест

// Row — одна строка результата parse-test.
type Row struct {
	N       int    `json:"n"`
	Line    string `json:"line"`
	Parsed  bool   `json:"parsed"`
	Skipped bool   `json:"skipped"`
	Vendor  string `json:"vendor,omitempty"`
	Reason  string `json:"reason,omitempty"`
	Device  string `json:"device,omitempty"`
	SrcIP   string `json:"src_ip,omitempty"`
	DstIP   string `json:"dst_ip,omitempty"`
	SrcPort uint32 `json:"src_port,omitempty"`
	DstPort uint32 `json:"dst_port,omitempty"`
	Action  string `json:"action,omitempty"`
	Proto   string `json:"proto,omitempty"`
	Rule    string `json:"rule,omitempty"`
	SrcZone string `json:"src_zone,omitempty"`
	DstZone string `json:"dst_zone,omitempty"`
	// SrcCountry / DstCountry — страна по GeoIP lookup, не поле CEF (cs3/cs5).
	SrcCountry   string `json:"src_country,omitempty"`
	DstCountry   string `json:"dst_country,omitempty"`
	BytesSent    uint64 `json:"bytes_sent,omitempty"`
	BytesRecv    uint64 `json:"bytes_recv,omitempty"`
	PacketsSent  uint64 `json:"packets_sent,omitempty"`
	PacketsRecv  uint64 `json:"packets_recv,omitempty"`
	ParserID     string `json:"parser_id,omitempty"`
	ParserName   string `json:"parser_name,omitempty"`
	BytesSentKey string `json:"bytes_sent_key,omitempty"`
	BytesRecvKey string `json:"bytes_recv_key,omitempty"`
}

// Result — сводка parse-test.
type Result struct {
	Received  int   `json:"received"`
	Parsed    int   `json:"parsed"`
	Skipped   int   `json:"skipped"`
	Errors    int   `json:"errors"`
	Truncated bool  `json:"truncated"`
	MaxLines  int   `json:"max_lines"`
	Results   []Row `json:"results"`
}

// Service — application use cases для /api/parse-test и /api/parse-samples.
type Service struct {
	parser  VerboseParser
	geo     GeoLookuper
	samples SamplesProvider
}

func New(parser VerboseParser, geo GeoLookuper, samples SamplesProvider) *Service {
	return &Service{parser: parser, geo: geo, samples: samples}
}

// Samples отдаёт пресеты строк по вендорам ({line, desc}).
func (s *Service) Samples() map[string][]parser.SampleLine {
	if s == nil || s.samples == nil {
		return map[string][]parser.SampleLine{}
	}
	out := s.samples.SamplesByVendor()
	if out == nil {
		return map[string][]parser.SampleLine{}
	}
	return out
}

// Run разбирает до MaxLines непустых строк из r.
func (s *Service) Run(r io.Reader) (Result, error) {
	if s == nil || s.parser == nil {
		return Result{MaxLines: MaxLines, Results: []Row{}}, nil
	}

	scanner := bufio.NewScanner(r)
	scanner.Buffer(make([]byte, 64*1024), 1024*1024)

	rows := make([]Row, 0, 32)
	var received, parsed, skipped int
	truncated := false

	for scanner.Scan() {
		line := scanner.Text()
		if strings.TrimSpace(line) == "" {
			continue
		}
		if received >= MaxLines {
			truncated = true
			break
		}
		received++

		res := s.parser.ParseVerbose(line)
		row := Row{
			N: received, Line: line,
			Parsed: res.OK, Skipped: res.Skipped, Vendor: res.Vendor,
			ParserID: res.ParserID, ParserName: res.ParserName,
			BytesSentKey: res.BytesSentKey, BytesRecvKey: res.BytesRecvKey,
		}

		switch {
		case res.OK:
			parsed++
			tl := res.Log
			row.Device = tl.Device
			row.SrcIP = tl.SrcIP
			row.DstIP = tl.DstIP
			row.SrcPort = tl.SrcPort
			row.DstPort = tl.DstPort
			row.Action = string(tl.Action)
			row.Proto = tl.Proto
			row.Rule = tl.Rule
			row.SrcZone = tl.SrcZone
			row.DstZone = tl.DstZone
			row.BytesSent = tl.BytesSent
			row.BytesRecv = tl.BytesRecv
			row.PacketsSent = tl.PacketsSent
			row.PacketsRecv = tl.PacketsRecv

			if s.geo != nil {
				if m := mapagg.IPGroupMeta(s.geo, tl.SrcIP, "country"); m.Valid {
					row.SrcCountry = m.Key
				}
				if m := mapagg.IPGroupMeta(s.geo, tl.DstIP, "country"); m.Valid {
					row.DstCountry = m.Key
				}
			}
		case res.Skipped:
			skipped++
			if res.Reason != "" {
				row.Reason = res.Reason
			} else {
				name := strings.TrimSpace(res.ParserName)
				if name == "" {
					name = res.Vendor
				}
				row.Reason = "распознано парсером «" + name + "», событие осознанно пропущено"
			}
		default:
			row.Reason = res.Reason
		}
		rows = append(rows, row)
	}
	if err := scanner.Err(); err != nil {
		return Result{}, err
	}

	return Result{
		Received:  received,
		Parsed:    parsed,
		Skipped:   skipped,
		Errors:    received - parsed - skipped,
		Truncated: truncated,
		MaxLines:  MaxLines,
		Results:   rows,
	}, nil
}
