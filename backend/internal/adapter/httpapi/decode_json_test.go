package httpapi

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestDecodeJSONBodyRejectsUnknownFields(t *testing.T) {
	var body struct {
		Username string `json:"username"`
		Password string `json:"password"`
	}
	req := httptest.NewRequest(http.MethodPost, "/", strings.NewReader(`{"username":"a","password":"b","role":"administrator"}`))
	rec := httptest.NewRecorder()
	if decodeJSONBody(rec, req, &body, defaultJSONBodyLimit) {
		t.Fatal("expected unknown field rejection")
	}
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400", rec.Code)
	}
}

func TestDecodeJSONBodyRejectsTrailingJSON(t *testing.T) {
	var body struct {
		Username string `json:"username"`
	}
	req := httptest.NewRequest(http.MethodPost, "/", strings.NewReader(`{"username":"a"}{}`))
	rec := httptest.NewRecorder()
	if decodeJSONBody(rec, req, &body, defaultJSONBodyLimit) {
		t.Fatal("expected trailing json rejection")
	}
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400", rec.Code)
	}
}

func TestDecodeJSONBodyRejectsDeepNesting(t *testing.T) {
	var body struct {
		Nested map[string]any `json:"nested"`
	}
	payload := `{"nested":{"a":{"b":{"c":{"d":{"e":{"f":1}}}}}}}`
	req := httptest.NewRequest(http.MethodPost, "/", strings.NewReader(payload))
	rec := httptest.NewRecorder()
	if decodeJSONBody(rec, req, &body, defaultJSONBodyLimit) {
		t.Fatal("expected deep json rejection")
	}
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400", rec.Code)
	}
}

func TestDecodeJSONBodyAcceptsValidPayload(t *testing.T) {
	var body struct {
		Username string `json:"username"`
		Password string `json:"password"`
	}
	req := httptest.NewRequest(http.MethodPost, "/", strings.NewReader(`{"username":"admin","password":"secret"}`))
	rec := httptest.NewRecorder()
	if !decodeJSONBody(rec, req, &body, defaultJSONBodyLimit) {
		t.Fatalf("unexpected failure: %s", rec.Body.String())
	}
	if body.Username != "admin" || body.Password != "secret" {
		t.Fatalf("body = %+v", body)
	}
}

func TestDecodeJSONBodyParseTestAllowsLongString(t *testing.T) {
	long := strings.Repeat("x", 100<<10) // 100 KiB — above Large, below ParseTest
	payload := `{"text":"` + long + `"}`
	var body struct {
		Text string `json:"text"`
	}

	req := httptest.NewRequest(http.MethodPost, "/", strings.NewReader(payload))
	rec := httptest.NewRecorder()
	if decodeJSONBody(rec, req, &body, largeJSONBodyLimit) {
		t.Fatal("expected 100 KiB string rejection at TLS/large limit")
	}

	req = httptest.NewRequest(http.MethodPost, "/", strings.NewReader(payload))
	rec = httptest.NewRecorder()
	if !decodeJSONBody(rec, req, &body, int64(maxParseTestSize)) {
		t.Fatalf("parse-test limit should accept 100 KiB text: %s", rec.Body.String())
	}
	if len(body.Text) != 100<<10 {
		t.Fatalf("len(text)=%d", len(body.Text))
	}
}
