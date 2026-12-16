package httpapi

import (
	"strings"
	"testing"

	"geoatlas/internal/config"
)

// authTier documents the middleware wrapping each route in NewServer.
// Keep in sync with routes_*.go and openapi.yaml / docs/ui.md «HTTP API».
type authTier string

const (
	tierPublic authTier = "public" // no session
	tierLogin  authTier = "login"  // any logged-in role
	tierAdmin  authTier = "admin"  // administrator or Bearer
	tierOps    authTier = "ops"    // administrator or Bearer (or AUTH/API_AUTH disabled)
)

func expectedAuthMatrix() map[string]authTier {
	return map[string]authTier{
		"GET /live":                                       tierPublic,
		"GET /api/live":                                   tierPublic,
		"GET /health":                                     tierPublic,
		"GET /api/health":                                 tierPublic,
		"GET /ready":                                      tierPublic,
		"GET /api/ready":                                  tierPublic,
		"GET /metrics":                                    tierOps,
		"POST /api/auth/login":                            tierPublic,
		"POST /api/auth/logout":                           tierPublic,
		"POST /api/auth/logout-all":                       tierPublic, // handler checks session; CSRF
		"GET /api/auth/sessions":                          tierAdmin,
		"DELETE /api/auth/sessions/{id}":                  tierAdmin,
		"POST /api/auth/sessions/revoke-user":             tierAdmin,
		"GET /api/auth/me":                                tierPublic, // handler returns 401 itself
		"PATCH /api/auth/me/preferences":                  tierLogin,
		"POST /api/auth/change-password":                  tierPublic, // handler checks session
		"POST /api/auth/geo-wizard-dismiss":               tierLogin,
		"GET /api/auth/check":                             tierPublic,
		"GET /api/auth/check-admin":                       tierPublic,
		"GET /api/auth/check-ops":                         tierPublic,
		"GET /api/events":                                 tierLogin,
		"GET /api/events/series":                          tierLogin,
		"GET /api/anomalies":                              tierLogin,
		"GET /api/anomalies/episodes":                     tierLogin,
		"GET /api/anomalies/summary":                      tierLogin,
		"GET /api/anomalies/status":                       tierOps,
		"GET /api/anomalies/settings":                     tierAdmin,
		"PUT /api/anomalies/settings":                     tierAdmin,
		"POST /api/anomalies/{fingerprint}/ack":           tierLogin,
		"POST /api/anomalies/{fingerprint}/assign":        tierLogin,
		"GET /api/system/status":                          tierLogin,
		"GET /api/system/version":                         tierLogin,
		"GET /api/geo-missing":                            tierAdmin,
		"GET /api/geo-ranges/export":                      tierOps,
		"POST /api/geo-ranges/clear":                      tierAdmin,
		"GET /api/geo-ranges":                             tierAdmin,
		"POST /api/geo-ranges":                            tierOps,
		"PUT /api/geo-ranges":                             tierOps,
		"DELETE /api/geo-ranges":                          tierOps,
		"GET /api/enterprise-nets":                        tierAdmin,
		"POST /api/enterprise-nets":                       tierOps,
		"DELETE /api/enterprise-nets/{start_ip}/{end_ip}": tierOps,
		"GET /api/ingest/stats":                           tierOps,
		"POST /api/ingest":                                tierOps,
		"POST /upload-geo":                                tierOps,
		"POST /upload-reputation":                         tierOps,
		"GET /api/reputation/lists":                       tierAdmin,
		"DELETE /api/reputation/lists/{name}":             tierOps,
		"GET /api/reputation/feeds":                       tierAdmin,
		"POST /api/reputation/feeds":                      tierOps,
		"PATCH /api/reputation/feeds/{name}":              tierOps,
		"DELETE /api/reputation/feeds/{name}":             tierOps,
		"GET /api/connectors":                             tierAdmin,
		"POST /api/connectors":                            tierOps,
		"GET /api/connectors/{id}":                        tierAdmin,
		"PATCH /api/connectors/{id}":                      tierOps,
		"DELETE /api/connectors/{id}":                     tierOps,
		"POST /api/connectors/apply":                      tierOps,
		"GET /api/reputation/catalog":                     tierAdmin,
		"POST /api/reputation/refresh":                    tierOps,
		"GET /api/reputation/settings":                    tierAdmin,
		"PUT /api/reputation/settings":                    tierAdmin,
		"GET /api/reputation/lookup":                      tierLogin,
		"GET /api/system/stats":                           tierAdmin,
		"GET /api/system/security":                        tierAdmin,
		"GET /api/system/login-policy":                    tierAdmin,
		"PUT /api/system/login-policy":                    tierAdmin,
		"GET /api/system/history":                         tierAdmin,
		"GET /api/system/edges-agg":                       tierAdmin,
		"POST /api/system/maintenance/backfill":           tierAdmin,
		"POST /api/system/alerts/ack":                     tierAdmin,
		"DELETE /api/system/alerts/ack":                   tierAdmin,
		"GET /api/system/install-profile":                 tierAdmin,
		"GET /api/system/retention":                       tierAdmin,
		"PUT /api/system/retention":                       tierAdmin,
		"GET /api/system/tls":                             tierAdmin,
		"PUT /api/system/tls":                             tierAdmin,
		"POST /api/system/tls/preview":                    tierAdmin,
		"POST /api/system/tls/reload":                     tierAdmin,
		"GET /api/system/backups":                         tierAdmin,
		"GET /api/dr/history":                             tierAdmin,
		"GET /api/audit":                                  tierAdmin,
		"POST /api/system/backups":                        tierAdmin,
		"POST /api/system/backups/{name}/attach":          tierAdmin,
		"POST /api/system/backups/{name}/detach":          tierAdmin,
		"DELETE /api/system/backups/{name}":               tierAdmin,
		"GET /api/system/backup-schedule":                 tierAdmin,
		"PUT /api/system/backup-schedule":                 tierAdmin,
		"GET /api/parse-errors":                           tierAdmin,
		"GET /api/parse-samples":                          tierAdmin,
		"POST /api/parse-test":                            tierAdmin,
		"POST /api/parse-errors/delete":                   tierAdmin,
		"GET /api/parsers":                                tierAdmin,
		"POST /api/parsers":                               tierAdmin,
		"PUT /api/parsers/order":                          tierAdmin,
		"POST /api/parsers/dry-run":                       tierAdmin,
		"GET /api/parsers/{id}":                           tierAdmin,
		"PUT /api/parsers/{id}":                           tierAdmin,
		"DELETE /api/parsers/{id}":                        tierAdmin,
		"GET /api/users":                                  tierAdmin,
		"GET /api/users/directory":                        tierLogin,
		"POST /api/users":                                 tierAdmin,
		"POST /api/users/{username}/role":                 tierAdmin,
		"POST /api/users/{username}/full-name":            tierAdmin,
		"POST /api/users/{username}/enabled":              tierAdmin,
		"POST /api/users/{username}/reset-password":       tierAdmin,
		"DELETE /api/users/{username}":                    tierAdmin,
		"GET /api/me/search-templates":                    tierLogin,
		"POST /api/me/search-templates":                   tierLogin,
		"PUT /api/me/search-templates/{id}":               tierLogin,
		"DELETE /api/me/search-templates/{id}":            tierLogin,
		"GET /api/search-templates":                       tierAdmin,
		"GET /api/me/hunts":                               tierLogin,
		"POST /api/me/hunts":                              tierLogin,
		"PUT /api/me/hunts/{id}":                          tierLogin,
		"DELETE /api/me/hunts/{id}":                       tierLogin,
		"POST /api/me/hunts/{id}/run":                     tierLogin,
		"GET /api/hunts":                                  tierAdmin,
		"GET /api/tokens":                                 tierAdmin,
		"POST /api/tokens":                                tierAdmin,
		"POST /api/tokens/{id}/rotate":                    tierAdmin,
		"DELETE /api/tokens/{id}":                         tierAdmin,
	}
}

func TestAuthMatrixCoversServerRoutes(t *testing.T) {
	want := expectedAuthMatrix()

	srv := NewServer(Params{
		Cfg: config.Config{
			ListenAddr:       ":0",
			MaxLogUploadSize: 1 << 20,
			Auth:             config.AuthConfig{APIAuthToken: "test-token"},
			Geo: config.GeoConfig{
				MaxUploadSize:   1 << 20,
				MaxUploadRanges: 100_000,
			},
			Reputation: config.ReputationConfig{MaxUploadSize: 1 << 20},
		},
	})

	muxRoutes := map[string]struct{}{}
	for _, route := range srv.Routes() {
		if route.Path == "" || route.Method == "" {
			continue
		}
		muxRoutes[strings.ToUpper(route.Method)+" "+route.Path] = struct{}{}
	}

	for route, tier := range want {
		switch tier {
		case tierPublic, tierLogin, tierAdmin, tierOps:
		default:
			t.Fatalf("%s: unknown tier %q", route, tier)
		}
		if _, ok := muxRoutes[route]; !ok {
			t.Errorf("auth matrix route missing in mux: %s", route)
		}
	}
	for route := range muxRoutes {
		if _, ok := want[route]; !ok {
			t.Errorf("mux route missing in auth matrix: %s", route)
		}
	}

	if want["GET /api/events"] != tierLogin {
		t.Fatal("map events must stay login-gated")
	}
	if want["GET /api/system/status"] != tierLogin {
		t.Fatal("system status pill must stay login-gated")
	}
	if want["POST /api/ingest"] != tierOps || want["POST /upload-geo"] != tierOps {
		t.Fatal("ingest and geo upload require ops (admin/Bearer), not operator session alone")
	}
	if want["GET /api/system/stats"] != tierAdmin {
		t.Fatal("system stats require admin")
	}
}
