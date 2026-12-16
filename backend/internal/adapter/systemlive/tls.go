package systemlive

import (
	"geoatlas/internal/usecase/system"
	usecasetls "geoatlas/internal/usecase/tls"
)

// TLSAdapter projects TLS Status into system alerts / stats.
type TLSAdapter struct {
	Svc *usecasetls.Service
}

func (a TLSAdapter) Snapshot() (system.TLSSnapshot, error) {
	if a.Svc == nil {
		return system.TLSSnapshot{}, nil
	}
	st, err := a.Svc.Status()
	if err != nil {
		return system.TLSSnapshot{}, err
	}
	return system.TLSSnapshot{
		Configured:   st.Configured,
		HTTPSEnabled: st.HTTPSEnabled,
		HTTPRedirect: st.HTTPRedirect,
		CertPresent:  st.CertPresent,
		KeyPresent:   st.KeyPresent,
		CertParsed:   st.Cert != nil,
	}, nil
}
