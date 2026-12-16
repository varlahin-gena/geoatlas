package system

import (
	"time"

	"geoatlas/internal/model"
)

// ConnectorPipelineRow — ops table on /system Pipeline (per syslog connector).
type ConnectorPipelineRow struct {
	ID                string  `json:"id"`
	ReceivedTotal     int64   `json:"received_total"`
	ReceivedPerSec    float64 `json:"received_per_sec"`
	DroppedTotal      int64   `json:"dropped_total"`
	AuthRejectedTotal int64   `json:"auth_rejected_total"`
	LastEventAt       string  `json:"last_event_at,omitempty"`
	SyslogUDP         float64 `json:"syslog_udp_processed"`
	SyslogTCP         float64 `json:"syslog_tcp_processed"`
	SyslogQueued      float64 `json:"syslog_queued"`
	SyslogDropped     float64 `json:"syslog_dropped"`
}

type SystemStatsResponse struct {
	Timestamp      string                        `json:"timestamp"`
	UptimeSec      float64                       `json:"uptime_sec"`
	Containers     map[string]map[string]float64 `json:"containers"`
	Pipeline       map[string]map[string]float64 `json:"pipeline"`
	Storage        map[string]map[string]float64 `json:"storage"`
	Health         map[string]map[string]any     `json:"health"`
	Alerts         []Alert                       `json:"alerts"`
	IngestSLO      IngestSLO                     `json:"ingest_slo"`
	Backend        BackendInfo                   `json:"backend_info"`
	InstallProfile *CapacityProfile              `json:"install_profile,omitempty"`
	EdgesAgg       EdgesAggView                  `json:"edges_agg"`
	Connectors     []ConnectorPipelineRow        `json:"connectors,omitempty"`
	TLS            TLSSnapshot                   `json:"tls,omitempty"`
}

// TLSSnapshot is a compact cert/HTTPS posture for system alerts (no PEM material).
type TLSSnapshot struct {
	Configured   bool   `json:"configured,omitempty"`
	HTTPSEnabled string `json:"https_enabled,omitempty"`
	HTTPRedirect string `json:"http_redirect,omitempty"`
	CertPresent  bool   `json:"cert_present,omitempty"`
	KeyPresent   bool   `json:"key_present,omitempty"`
	CertParsed   bool   `json:"cert_parsed,omitempty"`
}

// CapacityProfile is the installation sizing data required by system APIs.
// It mirrors the external install-profile document without coupling the use case
// to its file-format package.
type CapacityProfile struct {
	GeneratedAt  string          `json:"generated_at"`
	Host         ProfileHost     `json:"host"`
	Profile      string          `json:"profile"`
	ProfileLabel string          `json:"profile_label"`
	Limits       ProfileLimits   `json:"limits"`
	Capacity     ProfileCapacity `json:"capacity"`
}

// InstallMeta is written by start.sh (deploy/common/install_meta.sh).
type InstallMeta struct {
	Version string `json:"version"`
	Source  string `json:"source"`
	Ref     string `json:"ref"`
	Commit  string `json:"commit,omitempty"`
	Display string `json:"display"`
}

type ProfileHost struct {
	CPUCores    int    `json:"cpu_cores"`
	RAMMB       int    `json:"ram_mb"`
	DiskGBAvail int    `json:"disk_gb_avail"`
	Cgroup      string `json:"cgroup"`
}

type ProfileServiceLimits struct {
	// MemoryGB может быть дробным (tiny backend = 0.75).
	MemoryGB float64 `json:"memory_gb"`
	CPUs     int     `json:"cpus"`
}

type ProfileClickHouseLimits struct {
	ProfileServiceLimits
	MaxQueryMemoryBytes int64 `json:"max_query_memory_bytes"`
	ExternalSpillBytes  int64 `json:"external_spill_bytes"`
}

type ProfileBackendLimits struct {
	ProfileServiceLimits
	IngestWorkers       int   `json:"ingest_workers"`
	IngestQueueSize     int   `json:"ingest_queue_size"`
	IngestQueueMaxBytes int64 `json:"ingest_queue_max_bytes,omitempty"`
	IngestBatchSize     int   `json:"ingest_batch_size"`
}

type ProfileSyslogLimits struct {
	MemoryMB       int   `json:"memory_mb"`
	CPUs           int   `json:"cpus"`
	FifoSize       int   `json:"fifo_size,omitempty"`
	MemBufBytes    int64 `json:"mem_buf_bytes,omitempty"`
	DiskBufBytes   int64 `json:"disk_buf_bytes,omitempty"`
	UDPRcvbufBytes int64 `json:"udp_rcvbuf_bytes,omitempty"`
	IWSize         int   `json:"iw_size,omitempty"`
	TCPIWSize      int   `json:"tcp_iw_size,omitempty"`
	TCPMaxConn     int   `json:"tcp_max_conn,omitempty"`
}

type ProfileLimits struct {
	ClickHouse ProfileClickHouseLimits `json:"clickhouse"`
	Backend    ProfileBackendLimits    `json:"backend"`
	SyslogNG   ProfileSyslogLimits     `json:"syslog_ng"`
}

type ProfileCapacity struct {
	ExpectedEPSMin int `json:"expected_eps_min"`
	ExpectedEPSMax int `json:"expected_eps_max"`
}

// SystemStatusResponse is the compact status for authenticated indicators.
type SystemStatusResponse struct {
	Level      string  `json:"level"`
	AlertCount int     `json:"alert_count"`
	Alerts     []Alert `json:"alerts"`
}

// EdgesAggView is aggregate maintenance state and map-source guidance.
type EdgesAggView struct {
	State        string    `json:"state"`
	Phase        string    `json:"phase,omitempty"`
	Message      string    `json:"message"`
	RawRows      uint64    `json:"raw_rows"`
	AggRows      uint64    `json:"agg_rows"`
	DaysTotal    int       `json:"days_total"`
	DaysDone     int       `json:"days_done"`
	StartedAt    time.Time `json:"started_at,omitempty"`
	UpdatedAt    time.Time `json:"updated_at,omitempty"`
	PreferAgg    bool      `json:"prefer_agg"`
	GeoPreferAgg bool      `json:"geo_prefer_agg"`
	MapSource    string    `json:"map_source"`
}

type Alert struct {
	Level   string `json:"level"`
	Code    string `json:"code"`
	Target  string `json:"target"`
	Message string `json:"message"`
	Ackable bool   `json:"ackable,omitempty"`
}

type BackendInfo struct {
	GoVersion      string  `json:"go_version"`
	NumGoroutine   int     `json:"num_goroutine"`
	HeapAllocMB    float64 `json:"heap_alloc_mb"`
	GeoIndexRanges int     `json:"geo_index_ranges,omitempty"`
	GeoIndexMB     float64 `json:"geo_index_mb,omitempty"`
}

type HistoryResponse struct {
	Period  string                          `json:"period"`
	StepSec int                             `json:"step_sec"`
	From    string                          `json:"from"`
	To      string                          `json:"to"`
	Series  map[string][]model.HistoryPoint `json:"series"`
}

// HealthResult — готовность процесса (ClickHouse ping + ingest status).
// HTTP-код выставляет только httpapi по полю OK.
type HealthResult struct {
	OK   bool
	Body map[string]any
}
