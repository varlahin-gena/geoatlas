package mapsearch

import "testing"

func TestCompileSimple(t *testing.T) {
	c := Compile("  tcp  ")
	if c.Empty || c.Simple != "tcp" || c.Root != nil {
		t.Fatalf("%+v", c)
	}
}

func TestCompileAdvancedAND(t *testing.T) {
	c := Compile("country:Germany AND action:block")
	if c.Empty || c.Simple != "" || c.Root == nil || c.Root.Kind != KindAnd {
		t.Fatalf("%+v", c)
	}
}

func TestCompileInvalidIsEmpty(t *testing.T) {
	c := Compile(`country:"unterminated`)
	if !c.Empty {
		t.Fatalf("want empty on error, got %+v", c)
	}
}

func TestCompileAttackerTargetFields(t *testing.T) {
	c := Compile("src_ip=10.0.0.1 AND dst_port=443")
	if c.Empty || c.Simple != "" || c.Root == nil || c.Root.Kind != KindAnd {
		t.Fatalf("%+v", c)
	}
	c2 := Compile("attacker:1.2.3.4")
	if c2.Empty || c2.Root == nil || c2.Root.Field != FieldSrcIP || c2.Root.Op != OpContains {
		t.Fatalf("%+v", c2)
	}
	c3 := Compile("src_ip!=10.0.0.1")
	if c3.Empty || c3.Root == nil || c3.Root.Op != OpNe {
		t.Fatalf("%+v", c3)
	}
}

func TestCompileInSubnet(t *testing.T) {
	c := Compile("src_ip insubnet 10.0.0.0/8")
	if c.Empty || c.Root == nil || c.Root.Field != FieldSrcIP || c.Root.Op != OpInSubnet || c.Root.Value != "10.0.0.0/8" {
		t.Fatalf("%+v", c)
	}
	c2 := Compile("source address insubnet (10.0.0.0/8)")
	if c2.Empty || c2.Root == nil || c2.Root.Field != FieldSrcIP || c2.Root.Op != OpInSubnet || c2.Root.Value != "10.0.0.0/8" {
		t.Fatalf("%+v", c2)
	}
	c3 := Compile("dst_ip not_insubnet 192.168.0.0/16")
	if c3.Empty || c3.Root == nil || c3.Root.Field != FieldDstIP || c3.Root.Op != OpNotInSubnet {
		t.Fatalf("%+v", c3)
	}
}
