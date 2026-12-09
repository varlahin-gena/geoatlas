package httpapi

import (
	"net/http"
)

func (h *ParseHandler) ParseTest(w http.ResponseWriter, r *http.Request) {
	defer r.Body.Close()
	if h.parseTestUC == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "parse test unavailable"})
		return
	}
	result, err := h.parseTestUC.Run(r.Body)
	if err != nil {
		writeBadRequest(w, "invalid body")
		return
	}
	writeJSON(w, http.StatusOK, result)
}

// ParseSamples отдаёт примеры строк по вендорам для кнопок-пресетов.
// Форма: {"samples": {"usergate": [{"line","desc"}, ...]}}.
func (h *ParseHandler) ParseSamples(w http.ResponseWriter, r *http.Request) {
	var samples any = map[string]any{}
	if h.parseTestUC != nil {
		samples = h.parseTestUC.Samples()
	}
	writeJSON(w, http.StatusOK, map[string]any{"samples": samples})
}
