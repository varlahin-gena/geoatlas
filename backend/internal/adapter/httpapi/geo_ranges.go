package httpapi

import (
	"context"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"

	"geoatlas/internal/model"
	usecasegeo "geoatlas/internal/usecase/geo"
)

type geoRangeDTO struct {
	Network string  `json:"network"`
	StartIP uint32  `json:"start_ip"`
	EndIP   uint32  `json:"end_ip"`
	Country string  `json:"country"`
	Region  string  `json:"region"`
	City    string  `json:"city"`
	Lat     float64 `json:"lat"`
	Lon     float64 `json:"lon"`
}

type appendGeoRequest struct {
	Network string  `json:"network"`
	Country string  `json:"country"`
	Region  string  `json:"region"`
	City    string  `json:"city"`
	Lat     float64 `json:"lat"`
	Lon     float64 `json:"lon"`
}

type updateGeoRequest struct {
	OriginalNetwork string  `json:"original_network"`
	Network         string  `json:"network"`
	Country         string  `json:"country"`
	Region          string  `json:"region"`
	City            string  `json:"city"`
	Lat             float64 `json:"lat"`
	Lon             float64 `json:"lon"`
}

type deleteGeoRequest struct {
	Network string `json:"network"`
}

func (h *GeoHandler) toGeoRangeDTO(g model.GeoRange) geoRangeDTO {
	network := ""
	if h.geoUC != nil {
		network = h.geoUC.FormatNetwork(g.StartIP, g.EndIP)
	}
	return geoRangeDTO{
		Network: network,
		StartIP: g.StartIP,
		EndIP:   g.EndIP,
		Country: g.Country,
		Region:  g.Region,
		City:    g.City,
		Lat:     g.Lat,
		Lon:     g.Lon,
	}
}

func parseGeoRangesLimit(v string) int {
	limit := 2000
	if n, err := strconv.Atoi(strings.TrimSpace(v)); err == nil && n > 0 {
		limit = n
	}
	if limit > 10000 {
		limit = 10000
	}
	return limit
}

func (h *GeoHandler) ListGeoRanges(w http.ResponseWriter, r *http.Request) {
	if h.geoUC == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "geo service unavailable"})
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 2*time.Minute)
	defer cancel()

	result, err := h.geoUC.ListRanges(ctx, usecasegeo.ListRangesInput{
		Limit: parseGeoRangesLimit(r.URL.Query().Get("limit")),
		Query: r.URL.Query().Get("q"),
		IP:    strings.TrimSpace(r.URL.Query().Get("ip")),
	})
	if err != nil {
		writeDomainError(w, "geo list failed", err)
		return
	}

	items := make([]geoRangeDTO, 0, len(result.Items))
	for _, g := range result.Items {
		items = append(items, h.toGeoRangeDTO(g))
	}

	limits := map[string]any{
		"upload_max_bytes":  h.maxGeoUploadSize,
		"upload_max_ranges": h.maxGeoUploadRanges,
	}

	if result.IPLookup {
		writeJSON(w, http.StatusOK, map[string]any{
			"ok": true, "count": result.Total, "filtered": result.Filtered,
			"shown": len(items), "ip": result.IP, "ip_hit": result.IPHit, "ranges": items,
			"index_ready": h.geoUC.IndexReady(),
			"limits":      limits,
		})
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"ok": true, "count": result.Total, "filtered": result.Filtered,
		"shown": len(items), "truncated": result.Truncated, "ranges": items,
		"index_ready": h.geoUC.IndexReady(),
		"limits":      limits,
	})
}

func (h *GeoHandler) AppendGeoRange(w http.ResponseWriter, r *http.Request) {
	if h.geoUC == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "geo service unavailable"})
		return
	}
	extendConnDeadline(w, 5*time.Minute)
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Minute)
	defer cancel()

	var req appendGeoRequest
	if !decodeJSONBody(w, r, &req, defaultJSONBodyLimit) {
		return
	}

	result, err := h.geoUC.AppendRange(ctx, req.Network, req.Country, req.Region, req.City, req.Lat, req.Lon)
	if err != nil {
		writeDomainError(w, "geo append failed", err)
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"ok": true, "ranges": result.Count, "added": result.Label,
		"entry": h.toGeoRangeDTO(result.Entry), "reload": result.Reload, "backfill": result.Backfill,
	})
}

func (h *GeoHandler) UpdateGeoRange(w http.ResponseWriter, r *http.Request) {
	if h.geoUC == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "geo service unavailable"})
		return
	}
	extendConnDeadline(w, 5*time.Minute)
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Minute)
	defer cancel()

	var req updateGeoRequest
	if !decodeJSONBody(w, r, &req, defaultJSONBodyLimit) {
		return
	}

	result, err := h.geoUC.UpdateRange(ctx, req.OriginalNetwork, req.Network, req.Country, req.Region, req.City, req.Lat, req.Lon)
	if err != nil {
		writeDomainError(w, "geo update failed", err)
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"ok": true, "ranges": result.Count, "updated": result.Label,
		"entry": h.toGeoRangeDTO(result.Entry), "reload": result.Reload, "backfill": result.Backfill,
	})
}

func (h *GeoHandler) DeleteGeoRange(w http.ResponseWriter, r *http.Request) {
	if h.geoUC == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "geo service unavailable"})
		return
	}
	extendConnDeadline(w, 5*time.Minute)
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Minute)
	defer cancel()

	var req deleteGeoRequest
	if !decodeJSONBody(w, r, &req, defaultJSONBodyLimit) {
		return
	}

	result, err := h.geoUC.DeleteRange(ctx, req.Network)
	if err != nil {
		writeDomainError(w, "geo delete failed", err)
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"ok": true, "ranges": result.Count, "deleted": result.Label,
		"entry": h.toGeoRangeDTO(result.Entry), "reload": result.Reload, "backfill": result.Backfill,
	})
}

func (h *GeoHandler) ExportGeoRangesCSV(w http.ResponseWriter, r *http.Request) {
	if h.geoUC == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "geo service unavailable"})
		return
	}
	extendConnDeadline(w, exportWriteTimeout)
	ctx, cancel := context.WithTimeout(r.Context(), exportWriteTimeout)
	defer cancel()

	filename := "geoip-" + time.Now().UTC().Format("20060102-150405") + ".csv"
	out := &exportFlushWriter{w: w, filename: filename}
	if err := h.geoUC.ExportCSV(ctx, out); err != nil {
		if !out.started {
			writeDomainError(w, "geo export failed", err)
			return
		}
		slog.Error("geo export: write failed", "err", err)
	}
}

// exportFlushWriter ставит заголовки скачивания на первом байте и периодически
// сбрасывает буфер. Пока байт нет, хендлер ещё может ответить JSON-ошибкой.
// X-Accel-Buffering запрещает nginx копить весь CSV перед отдачей клиенту.
type exportFlushWriter struct {
	w        http.ResponseWriter
	filename string
	started  bool
	pending  int
}

func (f *exportFlushWriter) Write(p []byte) (int, error) {
	if !f.started {
		f.started = true
		h := f.w.Header()
		h.Set("Content-Type", "text/csv; charset=utf-8")
		h.Set("Content-Disposition", `attachment; filename="`+f.filename+`"`)
		h.Set("Cache-Control", "no-store")
		h.Set("X-Accel-Buffering", "no")
		h.Set("X-Content-Type-Options", "nosniff")
	}
	n, err := f.w.Write(p)
	f.pending += n
	if f.pending >= 256<<10 {
		f.pending = 0
		_ = http.NewResponseController(f.w).Flush()
		extendConnDeadline(f.w, exportWriteTimeout)
	}
	return n, err
}

func (h *GeoHandler) ClearGeoRanges(w http.ResponseWriter, r *http.Request) {
	if h.geoUC == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "geo service unavailable"})
		return
	}
	extendConnDeadline(w, 2*time.Minute)
	ctx, cancel := context.WithTimeout(r.Context(), 2*time.Minute)
	defer cancel()

	result, err := h.geoUC.ClearAll(ctx)
	if err != nil {
		writeDomainError(w, "geo clear failed", err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok": true, "index_before": result.IndexBefore, "ranges": 0,
	})
}
