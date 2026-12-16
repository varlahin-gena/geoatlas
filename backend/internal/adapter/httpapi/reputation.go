package httpapi

import (
	"context"
	"io"
	"net/http"
	"strings"
	"time"

	usecasereputation "geoatlas/internal/usecase/reputation"
)

type ReputationHandler struct{ *ReputationDeps }

func (h *ReputationHandler) UploadReputation(w http.ResponseWriter, r *http.Request) {
	if h.reputationUC == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "reputation service unavailable"})
		return
	}
	extendConnDeadline(w, longIOTimeout)
	ctx, cancel := context.WithTimeout(r.Context(), longIOTimeout)
	defer cancel()

	dryRun := isDryRun(r)
	var reader io.Reader
	ct := r.Header.Get("Content-Type")
	if strings.HasPrefix(ct, "multipart/form-data") {
		file, _, err := r.FormFile("file")
		if err != nil {
			writeBadRequest(w, "missing file")
			return
		}
		defer file.Close()
		reader = file
	} else {
		if r.Body == nil {
			writeBadRequest(w, "empty body")
			return
		}
		defer r.Body.Close()
		reader = r.Body
	}

	result, err := h.reputationUC.UploadCSV(ctx, reader, dryRun)
	if err != nil {
		writeDomainError(w, "reputation csv upload failed", err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok": true, "dry_run": result.DryRun, "ranges": result.Count, "lists": result.Lists,
	})
}

func (h *ReputationHandler) ListLists(w http.ResponseWriter, r *http.Request) {
	if h.reputationUC == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "reputation service unavailable"})
		return
	}
	lists, err := h.reputationUC.ListLists(r.Context())
	if err != nil {
		writeInternalError(w, "reputation list failed", err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "lists": lists})
}

func (h *ReputationHandler) DeleteList(w http.ResponseWriter, r *http.Request) {
	if h.reputationUC == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "reputation service unavailable"})
		return
	}
	extendConnDeadline(w, 10*time.Minute)
	name := r.PathValue("name")
	if err := h.reputationUC.DeleteList(r.Context(), name); err != nil {
		writeDomainError(w, "reputation delete failed", err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "deleted": name})
}

func (h *ReputationHandler) Refresh(w http.ResponseWriter, r *http.Request) {
	if h.reputationUC == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "reputation service unavailable"})
		return
	}
	extendConnDeadline(w, 10*time.Minute)
	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Minute)
	defer cancel()
	force := strings.EqualFold(r.URL.Query().Get("force"), "1") ||
		strings.EqualFold(r.URL.Query().Get("force"), "true")
	feedName := strings.TrimSpace(r.URL.Query().Get("name"))
	var (
		res usecasereputation.RefreshResult
		err error
	)
	if feedName != "" {
		res, err = h.reputationUC.RefreshFeed(ctx, feedName, force)
	} else {
		res, err = h.reputationUC.Refresh(ctx, force)
	}
	if err != nil {
		writeDomainError(w, "reputation refresh failed", err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":      true,
		"updated": res.Updated, "skipped": res.Skipped, "failed": res.Failed,
		"errors": res.Errors, "counts": res.Counts,
	})
}

func (h *ReputationHandler) Lookup(w http.ResponseWriter, r *http.Request) {
	if h.reputationUC == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "reputation service unavailable"})
		return
	}
	ip := r.URL.Query().Get("ip")
	hits, err := h.reputationUC.Lookup(ip)
	if err != nil {
		writeDomainError(w, "reputation lookup failed", err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "ip": ip, "hits": hits})
}

func (h *ReputationHandler) ListFeeds(w http.ResponseWriter, r *http.Request) {
	if h.reputationUC == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "reputation service unavailable"})
		return
	}
	feeds, err := h.reputationUC.ListFeeds()
	if err != nil {
		writeInternalError(w, "reputation feeds list failed", err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "feeds": feeds})
}

func (h *ReputationHandler) ListCatalog(w http.ResponseWriter, r *http.Request) {
	if h.reputationUC == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "reputation service unavailable"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "feeds": h.reputationUC.ListCatalog()})
}

func (h *ReputationHandler) AddFeed(w http.ResponseWriter, r *http.Request) {
	if h.reputationUC == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "reputation service unavailable"})
		return
	}
	var req struct {
		Name     string `json:"name"`
		URL      string `json:"url"`
		Category string `json:"category"`
		Format   string `json:"format"`
	}
	if !decodeJSONBody(w, r, &req, defaultJSONBodyLimit) {
		return
	}
	err := h.reputationUC.AddFeed(r.Context(), usecasereputation.Feed{
		Name: req.Name, URL: req.URL, Category: req.Category, Format: req.Format,
	})
	if err != nil {
		writeDomainError(w, "reputation add feed failed", err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "added": req.Name})
}

func (h *ReputationHandler) RemoveFeed(w http.ResponseWriter, r *http.Request) {
	if h.reputationUC == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "reputation service unavailable"})
		return
	}
	name := r.PathValue("name")
	if err := h.reputationUC.RemoveFeed(r.Context(), name); err != nil {
		writeDomainError(w, "reputation remove feed failed", err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "deleted": name})
}

func (h *ReputationHandler) UpdateFeed(w http.ResponseWriter, r *http.Request) {
	if h.reputationUC == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "reputation service unavailable"})
		return
	}
	name := r.PathValue("name")
	var req struct {
		URL      *string `json:"url"`
		Category *string `json:"category"`
		Format   *string `json:"format"`
		Enabled  *bool   `json:"enabled"`
	}
	if !decodeJSONBody(w, r, &req, defaultJSONBodyLimit) {
		return
	}
	feed, err := h.reputationUC.UpdateFeed(r.Context(), name, usecasereputation.FeedUpdate{
		URL: req.URL, Category: req.Category, Format: req.Format, Enabled: req.Enabled,
	})
	if err != nil {
		writeDomainError(w, "reputation update feed failed", err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "feed": feed})
}

func (h *ReputationHandler) GetSettings(w http.ResponseWriter, r *http.Request) {
	if h.reputationSettings == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "reputation settings unavailable"})
		return
	}
	st, err := h.reputationSettings.Get()
	if err != nil {
		writeInternalError(w, "reputation settings load failed", err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "settings": st})
}

func (h *ReputationHandler) PutSettings(w http.ResponseWriter, r *http.Request) {
	if h.reputationSettings == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "reputation settings unavailable"})
		return
	}
	var req struct {
		FetchIntervalHours int `json:"fetch_interval_hours"`
	}
	if !decodeJSONBody(w, r, &req, defaultJSONBodyLimit) {
		return
	}
	st, err := h.reputationSettings.Update(usecasereputation.Settings{
		FetchIntervalHours: req.FetchIntervalHours,
	})
	if err != nil {
		writeDomainError(w, "reputation settings update failed", err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "settings": st})
}
