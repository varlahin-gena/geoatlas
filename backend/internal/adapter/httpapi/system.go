package httpapi

import (
	"context"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"

	"geoatlas/internal/adapter/httpapi/loginthrottle"
	usecaseaudit "geoatlas/internal/usecase/auditlog"
	usecasebackup "geoatlas/internal/usecase/backup"
	usecaseretention "geoatlas/internal/usecase/retention"
	"geoatlas/internal/usecase/system"
	usecasetls "geoatlas/internal/usecase/tls"
)

type systemStatsPayload struct {
	system.SystemStatsResponse
	FailedLogins []loginthrottle.FailedLoginEvent `json:"failed_logins"`
}

func (h *SystemHandler) GetSystemStats(w http.ResponseWriter, r *http.Request) {
	if h.systemUC == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "system service unavailable"})
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), h.queryTimeout)
	defer cancel()

	resp, err := h.systemUC.CollectStats(ctx)
	if err != nil {
		writeInternalError(w, "system stats: fetch metrics failed", err)
		return
	}
	writeJSON(w, http.StatusOK, systemStatsPayload{
		SystemStatsResponse: resp,
		FailedLogins:        h.failedLoginsSnapshot(),
	})
}

func (h *SystemHandler) GetSystemStatus(w http.ResponseWriter, r *http.Request) {
	if h.systemUC == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "system service unavailable"})
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), h.queryTimeout)
	defer cancel()

	resp, err := h.systemUC.Status(ctx)
	if err != nil {
		writeInternalError(w, "system status: fetch metrics failed", err)
		return
	}
	writeJSON(w, http.StatusOK, resp)
}

func (h *SystemHandler) GetSystemVersion(w http.ResponseWriter, r *http.Request) {
	if h.systemUC == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "system service unavailable"})
		return
	}
	meta := h.systemUC.InstallMeta()
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":      true,
		"version": meta.Version,
		"source":  meta.Source,
		"ref":     meta.Ref,
		"commit":  meta.Commit,
		"display": meta.Display,
	})
}

func (h *SystemHandler) GetSystemHistory(w http.ResponseWriter, r *http.Request) {
	if h.systemUC == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "system service unavailable"})
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), h.queryTimeout)
	defer cancel()

	q := r.URL.Query()
	resp, err := h.systemUC.History(ctx, q.Get("period"), q.Get("metrics"))
	if err != nil {
		writeInternalError(w, "system history: fetch failed", err)
		return
	}
	writeJSON(w, http.StatusOK, resp)
}

func (h *SystemHandler) GetEdgesAggStatus(w http.ResponseWriter, r *http.Request) {
	if h.systemUC == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "system service unavailable"})
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), healthTimeout)
	defer cancel()
	writeJSON(w, http.StatusOK, h.systemUC.EdgesAgg(ctx))
}

func (h *SystemHandler) PostMaintenanceBackfill(w http.ResponseWriter, r *http.Request) {
	if h.systemUC == nil || !h.systemUC.ScheduleMaintenanceBackfill(r.Context()) {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{
			"error": "maintenance scheduler unavailable",
		})
		return
	}
	writeJSON(w, http.StatusAccepted, map[string]any{
		"ok": true, "scheduled": true, "job": "edges_geo_backfill", "status": "/api/system/edges-agg",
	})
}

type systemAlertAckRequest struct {
	Code   string `json:"code"`
	Target string `json:"target"`
}

func (h *SystemHandler) PostSystemAlertAck(w http.ResponseWriter, r *http.Request) {
	if h.systemUC == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "system service unavailable"})
		return
	}
	var req systemAlertAckRequest
	if !decodeJSONBody(w, r, &req, smallJSONBodyLimit) {
		return
	}
	req.Code = strings.TrimSpace(req.Code)
	req.Target = strings.TrimSpace(req.Target)
	if req.Code == "" {
		writeBadRequest(w, "code is required")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), h.queryTimeout)
	defer cancel()
	if err := h.systemUC.AckAlert(ctx, req.Code, req.Target); err != nil {
		switch {
		case errors.Is(err, system.ErrAlertNotFound):
			writeJSON(w, http.StatusNotFound, map[string]any{"error": err.Error()})
		case errors.Is(err, system.ErrAlertNotAckable):
			writeJSON(w, http.StatusConflict, map[string]any{"error": err.Error()})
		default:
			writeInternalError(w, "system alert ack failed", err)
		}
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "code": req.Code, "target": req.Target})
}

func (h *SystemHandler) DeleteSystemAlertAck(w http.ResponseWriter, r *http.Request) {
	if h.systemUC == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "system service unavailable"})
		return
	}
	var req systemAlertAckRequest
	if !decodeJSONBody(w, r, &req, smallJSONBodyLimit) {
		return
	}
	req.Code = strings.TrimSpace(req.Code)
	req.Target = strings.TrimSpace(req.Target)
	if req.Code == "" {
		writeBadRequest(w, "code is required")
		return
	}
	h.systemUC.UnackAlert(req.Code, req.Target)
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "code": req.Code, "target": req.Target})
}

func (h *SystemHandler) GetInstallProfile(w http.ResponseWriter, r *http.Request) {
	if h.systemUC == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "system service unavailable"})
		return
	}
	profile, err := h.systemUC.InstallProfile()
	if err != nil {
		writeJSON(w, http.StatusNotFound, map[string]any{"error": "install profile not found"})
		return
	}
	writeJSON(w, http.StatusOK, profile)
}

func (h *SystemHandler) GetRetention(w http.ResponseWriter, r *http.Request) {
	if h.retentionUC == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "retention service unavailable"})
		return
	}
	settings, err := h.retentionUC.Get()
	if err != nil {
		writeInternalError(w, "retention get failed", err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "retention": settings})
}

func (h *SystemHandler) PutRetention(w http.ResponseWriter, r *http.Request) {
	if h.retentionUC == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "retention service unavailable"})
		return
	}
	var req usecaseretention.Settings
	if !decodeJSONBody(w, r, &req, defaultJSONBodyLimit) {
		return
	}
	timeout := h.queryTimeout
	if timeout <= 0 {
		timeout = 2 * time.Minute
	}
	extendConnDeadline(w, timeout)
	ctx, cancel := context.WithTimeout(r.Context(), timeout)
	defer cancel()

	out, err := h.retentionUC.Update(ctx, req)
	if err != nil {
		writeAuditEvent(ctx, h.logs, usecaseaudit.AuditEvent{
			Actor:        actorFromRequest(r),
			Action:       "system.retention.update",
			ResourceType: "retention",
			ResourceID:   "system",
			Result:       "failed",
			IP:           clientIPFromRequest(r),
			Details:      map[string]any{"error": err.Error()},
		})
		writeDomainError(w, "retention update failed", err)
		return
	}
	writeAuditEvent(ctx, h.logs, usecaseaudit.AuditEvent{
		Actor:        actorFromRequest(r),
		Action:       "system.retention.update",
		ResourceType: "retention",
		ResourceID:   "system",
		Result:       "succeeded",
		IP:           clientIPFromRequest(r),
		Details: map[string]any{
			"traffic_logs_days":   out.TrafficLogsDays,
			"edges_days":          out.EdgesDays,
			"parse_errors_days":   out.ParseErrorsDays,
			"system_metrics_days": out.SystemMetricsDays,
		},
	})
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "retention": out})
}

func (h *SystemHandler) GetBackups(w http.ResponseWriter, r *http.Request) {
	if h.backupUC == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "backup service unavailable"})
		return
	}
	cat, err := h.backupUC.Catalog()
	if err != nil {
		writeInternalError(w, "backup catalog failed", err)
		return
	}
	writeJSON(w, http.StatusOK, cat)
}

func (h *SystemHandler) PostBackup(w http.ResponseWriter, r *http.Request) {
	if h.backupUC == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "backup service unavailable"})
		return
	}
	err := h.backupUC.ScheduleCreate(r.Context(), usecasebackup.SourceManual, actorFromRequest(r))
	if err != nil {
		writeDomainError(w, "backup schedule failed", err)
		return
	}
	writeJSON(w, http.StatusAccepted, map[string]any{
		"ok": true, "scheduled": true, "status": h.backupUC.Status(),
	})
}

func (h *SystemHandler) PostBackupAttach(w http.ResponseWriter, r *http.Request) {
	if h.backupUC == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "backup service unavailable"})
		return
	}
	name := strings.TrimSpace(r.PathValue("name"))
	err := h.backupUC.ScheduleAttach(r.Context(), name, actorFromRequest(r))
	if err != nil {
		writeDomainError(w, "backup attach failed", err)
		return
	}
	writeJSON(w, http.StatusAccepted, map[string]any{
		"ok": true, "scheduled": true, "action": "attach", "status": h.backupUC.Status(),
	})
}

func (h *SystemHandler) PostBackupDetach(w http.ResponseWriter, r *http.Request) {
	if h.backupUC == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "backup service unavailable"})
		return
	}
	name := strings.TrimSpace(r.PathValue("name"))
	err := h.backupUC.ScheduleDetach(r.Context(), name, actorFromRequest(r))
	if err != nil {
		writeDomainError(w, "backup detach failed", err)
		return
	}
	writeJSON(w, http.StatusAccepted, map[string]any{
		"ok": true, "scheduled": true, "action": "detach", "status": h.backupUC.Status(),
	})
}

func (h *SystemHandler) DeleteBackup(w http.ResponseWriter, r *http.Request) {
	if h.backupUC == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "backup service unavailable"})
		return
	}
	extendConnDeadline(w, longIOTimeout)
	name := strings.TrimSpace(r.PathValue("name"))
	if err := h.backupUC.DeleteBackup(r.Context(), name, actorFromRequest(r)); err != nil {
		writeDomainError(w, "backup delete failed", err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "deleted": name})
}

func (h *SystemHandler) GetBackupSchedule(w http.ResponseWriter, r *http.Request) {
	if h.backupUC == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "backup service unavailable"})
		return
	}
	sch, err := h.backupUC.GetSchedule()
	if err != nil {
		writeInternalError(w, "backup schedule get failed", err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "schedule": sch})
}

func (h *SystemHandler) PutBackupSchedule(w http.ResponseWriter, r *http.Request) {
	if h.backupUC == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "backup service unavailable"})
		return
	}
	var body struct {
		Enabled      *bool  `json:"enabled"`
		Hour         *int   `json:"hour"`
		Minute       *int   `json:"minute"`
		Timezone     string `json:"timezone"`
		Keep         *int   `json:"keep"`
		IncludeEdges *bool  `json:"include_edges"`
		IncludeAuth  *bool  `json:"include_auth"`
	}
	if !decodeJSONBody(w, r, &body, defaultJSONBodyLimit) {
		return
	}
	cur, err := h.backupUC.GetSchedule()
	if err != nil {
		writeInternalError(w, "backup schedule get failed", err)
		return
	}
	if body.Enabled != nil {
		cur.Enabled = *body.Enabled
	}
	if body.Hour != nil {
		cur.Hour = *body.Hour
	}
	if body.Minute != nil {
		cur.Minute = *body.Minute
	}
	if strings.TrimSpace(body.Timezone) != "" {
		cur.Timezone = strings.TrimSpace(body.Timezone)
	}
	if body.Keep != nil {
		cur.Keep = *body.Keep
	}
	if body.IncludeEdges != nil {
		cur.IncludeEdges = *body.IncludeEdges
	}
	if body.IncludeAuth != nil {
		cur.IncludeAuth = *body.IncludeAuth
	}
	out, err := h.backupUC.UpdateSchedule(r.Context(), cur, actorFromRequest(r))
	if err != nil {
		writeDomainError(w, "backup schedule update failed", err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "schedule": out})
}

func (h *SystemHandler) GetDRHistory(w http.ResponseWriter, r *http.Request) {
	if h.logs == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "history service unavailable"})
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), h.queryTimeout)
	defer cancel()
	items, err := h.listDRHistory(ctx, r)
	if err != nil {
		writeInternalError(w, "dr history failed", err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": items})
}

func (h *SystemHandler) GetAuditLog(w http.ResponseWriter, r *http.Request) {
	if h.logs == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "audit service unavailable"})
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), h.queryTimeout)
	defer cancel()
	items, err := h.listAuditLog(ctx, r)
	if err != nil {
		writeInternalError(w, "audit log failed", err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": items})
}

func parseSince(raw string) time.Time {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return time.Time{}
	}
	if ts, err := time.Parse(time.RFC3339, raw); err == nil {
		return ts
	}
	return time.Time{}
}

func parseLimit(raw string) int {
	if raw == "" {
		return 100
	}
	n, err := strconv.Atoi(raw)
	if err != nil {
		return 100
	}
	return n
}

func (h *SystemHandler) listDRHistory(ctx context.Context, r *http.Request) ([]usecaseaudit.DREvent, error) {
	q := r.URL.Query()
	return h.logs.ListDR(ctx, usecaseaudit.DRQuery{
		Since:  parseSince(q.Get("since")),
		Limit:  parseLimit(q.Get("limit")),
		Action: q.Get("action"),
		Status: q.Get("status"),
		Actor:  q.Get("actor"),
	})
}

func (h *SystemHandler) listAuditLog(ctx context.Context, r *http.Request) ([]usecaseaudit.AuditEvent, error) {
	q := r.URL.Query()
	return h.logs.ListAudit(ctx, usecaseaudit.AuditQuery{
		Since:  parseSince(q.Get("since")),
		Limit:  parseLimit(q.Get("limit")),
		Action: q.Get("action"),
		Result: q.Get("result"),
		Actor:  q.Get("actor"),
	})
}

func (h *SystemHandler) GetTLS(w http.ResponseWriter, r *http.Request) {
	if h.tlsUC == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "tls service unavailable"})
		return
	}
	st, err := h.tlsUC.Status()
	if err != nil {
		writeInternalError(w, "tls status failed", err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "tls": st})
}

func (h *SystemHandler) PostTLSPreview(w http.ResponseWriter, r *http.Request) {
	if h.tlsUC == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "tls service unavailable"})
		return
	}
	var req struct {
		CertPEM string `json:"cert_pem"`
		KeyPEM  string `json:"key_pem"`
	}
	if !decodeJSONBody(w, r, &req, largeJSONBodyLimit) {
		return
	}
	info, err := h.tlsUC.Preview(usecasetls.UpdateInput{CertPEM: req.CertPEM, KeyPEM: req.KeyPEM})
	if err != nil {
		if errors.Is(err, usecasetls.ErrInvalidPEM) {
			writeBadRequest(w, err.Error())
			return
		}
		writeInternalError(w, "tls preview failed", err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "cert": info})
}

func (h *SystemHandler) PutTLS(w http.ResponseWriter, r *http.Request) {
	if h.tlsUC == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "tls service unavailable"})
		return
	}
	var req struct {
		CertPEM         string `json:"cert_pem"`
		KeyPEM          string `json:"key_pem"`
		CurrentPassword string `json:"current_password"`
	}
	if !decodeJSONBody(w, r, &req, largeJSONBodyLimit) {
		return
	}
	if _, ok := h.reauth.Require(w, r, req.CurrentPassword); !ok {
		return
	}
	updated, err := h.tlsUC.Update(usecasetls.UpdateInput{CertPEM: req.CertPEM, KeyPEM: req.KeyPEM})
	if err != nil {
		writeAuditEvent(r.Context(), h.logs, usecaseaudit.AuditEvent{
			Actor:        actorFromRequest(r),
			Action:       "system.tls.update",
			ResourceType: "tls",
			ResourceID:   "https",
			Result:       "failed",
			IP:           clientIPFromRequest(r),
			Details:      map[string]any{"error": err.Error()},
		})
		if errors.Is(err, usecasetls.ErrUnavailable) {
			writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "tls storage unavailable"})
			return
		}
		if errors.Is(err, usecasetls.ErrInvalidPEM) {
			writeBadRequest(w, err.Error())
			return
		}
		writeInternalError(w, "tls update failed", err)
		return
	}
	reload := h.tlsUC.Reload()
	writeAuditEvent(r.Context(), h.logs, usecaseaudit.AuditEvent{
		Actor:        actorFromRequest(r),
		Action:       "system.tls.update",
		ResourceType: "tls",
		ResourceID:   "https",
		Result:       "succeeded",
		IP:           clientIPFromRequest(r),
		Details:      map[string]any{"backup_saved": updated.BackupSaved},
	})
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":           true,
		"reload":       reload,
		"cert":         updated.Cert,
		"backup_saved": updated.BackupSaved,
	})
}

func (h *SystemHandler) PostTLSReload(w http.ResponseWriter, r *http.Request) {
	if h.tlsUC == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "tls service unavailable"})
		return
	}
	var body reauthOnlyRequest
	if !decodeJSONBody(w, r, &body, defaultJSONBodyLimit) {
		return
	}
	if _, ok := h.reauth.Require(w, r, body.CurrentPassword); !ok {
		return
	}
	reload := h.tlsUC.Reload()
	writeAuditEvent(r.Context(), h.logs, usecaseaudit.AuditEvent{
		Actor:        actorFromRequest(r),
		Action:       "system.tls.reload",
		ResourceType: "tls",
		ResourceID:   "https",
		Result:       "succeeded",
		IP:           clientIPFromRequest(r),
		Details:      map[string]any{"reloaded": reload.Reloaded, "restart_required": reload.RestartRequired},
	})
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "reload": reload})
}

func (h *SystemHandler) failedLoginsSnapshot() []loginthrottle.FailedLoginEvent {
	if h == nil || h.loginLimiter == nil {
		return []loginthrottle.FailedLoginEvent{}
	}
	out := h.loginLimiter.SnapshotFailures()
	if out == nil {
		return []loginthrottle.FailedLoginEvent{}
	}
	return out
}
