package parser

import (
	"net"
	"regexp"
	"strconv"
	"strings"

	"geoatlas/internal/model"
)

type Parser interface {
	Vendor() string
	CanParse(line string) bool
	Parse(line string) (model.TrafficLog, bool)
}

// SkipParser — опциональный интерфейс. Парсер может реализовать его, чтобы сообщить,
// что строка им распознана, но осознанно не нужна (это НЕ ошибка парсинга).
// Пример: служебные события Cisco ASA/FTD без пары IPv4.
type SkipParser interface {
	ShouldSkip(line string) bool
}

type Registry struct {
	parsers []Parser
}

func NewRegistry(p ...Parser) *Registry {
	return &Registry{parsers: p}
}

// ParseResult — детальный итог разбора одной строки (для диагностики/тест-страницы).
type ParseResult struct {
	OK           bool             // удалось ли разобрать строку
	Skipped      bool             // строка распознана, но осознанно пропущена (не ошибка)
	Log          model.TrafficLog // результат разбора (валиден только при OK)
	Vendor       string           // парсер, который успешно разобрал либо распознал/пропустил строку
	ParserID     string           // id правила (RuleParser.ID или встроенный cisco-asa/cisco-ftd)
	ParserName   string           // отображаемое имя правила, если парсер его знает
	BytesSentKey string           // ключ сырой строки для байт src→dst, если известен
	BytesRecvKey string           // ключ сырой строки для байт dst→src, если известен
	Reason       string           // причина неудачи или пропуска (при !OK)
}

// ParseVerbose повторяет логику Parse, но возвращает подробности:
// какой парсер сработал, был ли это осознанный пропуск, либо почему строку
// не удалось разобрать.
func (r *Registry) ParseVerbose(line string) ParseResult {
	line = strings.TrimSpace(line)
	if line == "" {
		return ParseResult{Reason: "пустая строка"}
	}

	var matched []Parser // CanParse сработал, но Parse не смог и это не skip
	for _, p := range r.parsers {
		if !p.CanParse(line) {
			continue
		}
		if t, ok := p.Parse(line); ok {
			// GeoIP и /24-агрегации — только IPv4; IPv6/не-IP события отбрасываем.
			if !IsIPv4(t.SrcIP) || !IsIPv4(t.DstIP) {
				res := withParserMeta(ParseResult{
					Skipped: true,
					Reason:  "нет пары IPv4 (src/dst)",
				}, p)
				return res
			}
			return withParserMeta(ParseResult{OK: true, Log: t}, p)
		}
		// Парсер распознал формат, но штатно не хочет это событие?
		if sp, ok := p.(SkipParser); ok && sp.ShouldSkip(line) {
			return withParserMeta(ParseResult{
				Skipped: true,
				Reason:  "нет пары IPv4 (src/dst)",
			}, p)
		}
		matched = append(matched, p)
	}

	if len(matched) > 0 {
		names := make([]string, len(matched))
		for i, p := range matched {
			names[i] = p.Vendor()
		}
		res := ParseResult{
			Reason: "формат распознан парсером(ами) [" +
				strings.Join(names, ", ") +
				"], но строку не удалось разобрать",
		}
		if len(matched) == 1 {
			res = withParserMeta(res, matched[0])
		}
		return res
	}
	return ParseResult{Reason: "ни один парсер не подошёл (неизвестный формат)"}
}

// withParserMeta копирует id, имя и ключи байт с парсера, который претендует на строку.
// ID() опционален: у Cisco без метода id берётся из вендора (cisco-asa / cisco-ftd).
func withParserMeta(res ParseResult, p Parser) ParseResult {
	if p == nil {
		return res
	}
	res.Vendor = p.Vendor()
	if idp, ok := p.(interface{ ID() string }); ok {
		res.ParserID = strings.TrimSpace(idp.ID())
	}
	if res.ParserID == "" {
		switch res.Vendor {
		case "cisco-asa", "cisco-ftd":
			res.ParserID = res.Vendor
		}
	}
	if np, ok := p.(interface{ Name() string }); ok {
		res.ParserName = strings.TrimSpace(np.Name())
	}
	if bk, ok := p.(interface{ ByteKeys() (string, string) }); ok {
		res.BytesSentKey, res.BytesRecvKey = bk.ByteKeys()
	}
	return res
}

// Parse — тонкая обёртка над ParseVerbose. Поведение идентично прежней реализации:
// побеждает первый парсер, у которого CanParse и Parse успешны.
// Для осознанно пропущенных строк возвращает ok=false (как и для ошибок).
func (r *Registry) Parse(line string) (model.TrafficLog, bool) {
	res := r.ParseVerbose(line)
	return res.Log, res.OK
}

// IsIPv4 — true, если s — валидный IPv4 (не IPv6 и не произвольная строка).
func IsIPv4(s string) bool {
	ip := net.ParseIP(strings.TrimSpace(s))
	return ip != nil && ip.To4() != nil
}

// ipv4RE — эвристика «в строке есть IPv4-подобное число» (не строгая валидация октетов).
// Используется для skip/parse_errors и Cisco ShouldSkip.
var ipv4RE = regexp.MustCompile(`\b\d{1,3}(?:\.\d{1,3}){3}\b`)

// ContainsIPv4 — true, если в сырой строке есть хотя бы одно IPv4-подобное вхождение.
func ContainsIPv4(line string) bool {
	return ipv4RE.FindString(line) != ""
}

// NormalizeAction приводит action к нижнему регистру и обрезает пробелы.
func NormalizeAction(raw string) model.TrafficAction {
	s := strings.ToLower(strings.TrimSpace(raw))
	if s == "" {
		return model.ActionUnknown
	}
	return model.TrafficAction(s)
}

// parseUint32 — общая утилита для парсеров
func parseUint32(s string) uint32 {
	v, _ := strconv.ParseUint(strings.TrimSpace(s), 10, 32)
	return uint32(v)
}

// parseUint64 — общая утилита для парсеров
func parseUint64(s string) uint64 {
	v, _ := strconv.ParseUint(strings.TrimSpace(s), 10, 64)
	return v
}
