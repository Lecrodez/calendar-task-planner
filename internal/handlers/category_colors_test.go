package handler

import (
	"encoding/json"
	"maps"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestCategoryColors(t *testing.T) {
	const path = "/me/category-colors"
	store := newTaskTestStore(t)
	other, err := store.CreateUser(t.Context(), "other@example.test", "Other", "test-only")
	if err != nil {
		t.Fatal(err)
	}
	tokens := testTokens(t, 'c')
	router := NewRouter(store, store, tokens)
	issue := func(id int64) string {
		t.Helper()
		token, err := tokens.Issue(id)
		if err != nil {
			t.Fatal(err)
		}
		return token
	}
	ownerToken, otherToken := issue(testOwnerID), issue(other.ID)

	send := func(method, token, body string, status int) *httptest.ResponseRecorder {
		t.Helper()
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		if rec.Code != status || (status == http.StatusNoContent && rec.Body.Len() != 0) {
			t.Fatalf("%s %s: got HTTP %d (%s), want HTTP %d", method, path, rec.Code, rec.Body, status)
		}
		return rec
	}
	expectColors := func(token string, want map[string]string) {
		t.Helper()
		rec := send(http.MethodGet, token, "", http.StatusOK)
		var got map[string]string
		if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil || got == nil || !maps.Equal(got, want) {
			t.Fatalf("got %s, want %v, decode error: %v", rec.Body, want, err)
		}
	}

	send(http.MethodGet, "", "", http.StatusUnauthorized)
	send(http.MethodPatch, "", `{"important_urgent":"#FA8072"}`, http.StatusUnauthorized)
	expectColors(ownerToken, map[string]string{})

	send(http.MethodPatch, ownerToken, `{"important_urgent":"#FA8072"}`, http.StatusNoContent)
	send(http.MethodPatch, ownerToken, `{"important_not_urgent":"#8064e9"}`, http.StatusNoContent)
	send(http.MethodPatch, ownerToken, `{"important_urgent":"#123456"}`, http.StatusNoContent)
	for _, body := range []string{
		`null`,
		`{"unknown":"#123456"}`,
		`{"important_urgent":42}`,
		`{"important_urgent":"#abcdef","important_not_urgent":"red"}`,
	} {
		send(http.MethodPatch, ownerToken, body, http.StatusBadRequest)
	}
	expectColors(ownerToken, map[string]string{"important_urgent": "#123456", "important_not_urgent": "#8064e9"})
	expectColors(otherToken, map[string]string{})

	send(http.MethodPatch, ownerToken, `{"important_urgent":null}`, http.StatusNoContent)
	expectColors(ownerToken, map[string]string{"important_not_urgent": "#8064e9"})
	send(http.MethodPatch, otherToken, `{"important_urgent":null}`, http.StatusNoContent)
	expectColors(otherToken, map[string]string{})
}
