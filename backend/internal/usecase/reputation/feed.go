package reputation

// Feed is the application DTO for a URL-backed reputation list.
type Feed struct {
	Name     string `json:"name"`
	URL      string `json:"url"`
	Category string `json:"category"`
	Format   string `json:"format"`
	// Enabled: nil in JSON means on (backward compatible with older feeds files).
	Enabled *bool `json:"enabled,omitempty"`
}

// IsEnabled reports whether the feed participates in fetch and map matching.
// Missing/nil Enabled is treated as enabled.
func (f Feed) IsEnabled() bool {
	return f.Enabled == nil || *f.Enabled
}

// SetEnabled returns a copy with Enabled set explicitly.
func (f Feed) SetEnabled(on bool) Feed {
	f.Enabled = &on
	return f
}
