package httpapi

import (
	"net/http"
	"strings"

	"geoatlas/internal/adapter/httpapi/authmw"
	"geoatlas/internal/auth"
	"geoatlas/internal/config"
	usecaseauth "geoatlas/internal/usecase/auth"
)

// ReauthChecker — повторная проверка пароля актёра для чувствительных операций cookie-сессии.
// Bearer / AUTH_DISABLED пропускаются (как CSRF).
type ReauthChecker struct {
	authDisabled bool
	authUC       *usecaseauth.Service
	sessions     SessionParser
	ba           authmw.BearerAuth
}

func NewReauthChecker(cfg config.Config, authUC *usecaseauth.Service, sessions SessionParser, apiTokens APITokenStore) ReauthChecker {
	envTokens := cfg.APIAuthTokens()
	if cfg.Auth.APIAuthDisabled {
		envTokens = nil
	}
	opsTokens := cfg.APIOpsTokens()
	if cfg.Auth.APIAuthDisabled {
		opsTokens = nil
	}
	return ReauthChecker{
		authDisabled: cfg.Auth.Disabled,
		authUC:       authUC,
		sessions:     sessions,
		ba:           newBearerAuth(envTokens, opsTokens, apiTokens),
	}
}

// Require проверяет current_password для cookie-сессии. Возвращает username актёра.
func (c ReauthChecker) Require(w http.ResponseWriter, r *http.Request, password string) (string, bool) {
	if c.authDisabled {
		return actorFromRequest(r), true
	}
	if c.ba.Any(r) {
		return actorFromRequest(r), true
	}
	password = strings.TrimSpace(password)
	if password == "" {
		writeBadRequest(w, "current_password is required")
		return "", false
	}
	sess, ok := actorSession(r, c.sessions)
	if !ok {
		writeJSON(w, http.StatusUnauthorized, map[string]any{"error": "unauthorized"})
		return "", false
	}
	if c.authUC == nil || !c.authUC.VerifyPassword(sess.Username, password) {
		// 403: cookie-сессия жива, неверный только re-auth пароль (не «сессия умерла»).
		writeJSON(w, http.StatusForbidden, map[string]any{"error": "current password is incorrect"})
		return "", false
	}
	return sess.Username, true
}

func actorSession(r *http.Request, sessions SessionParser) (auth.Session, bool) {
	if sess, ok := SessionFromContext(r.Context()); ok {
		return sess, true
	}
	if sessions == nil {
		return auth.Session{}, false
	}
	sess, err := SessionFromRequest(r, sessions)
	return sess, err == nil
}
