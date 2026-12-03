#!/usr/bin/env bash
# Хелперы host firewall для установщиков (UFW / firewalld).
# Использование:
#   source deploy/common/firewall_helpers.sh
#   ga_ufw_allow_syslog
#   ga_firewalld_allow_syslog
#
# Env:
#   GA_SYSLOG_ALLOW_FROM=CIDR|IP — открыть syslog-порты только с этого источника; иначе any.
#   GA_CONNECTOR_EXTRA_PORTS=5514-5529 — доп. порты (как в compose); плюс всегда 514.

_ga_fw_log() { echo "[$(date +'%F %T')] [firewall] $*" >&2; }

# Очередь Include= (glob / относительные → /etc/ssh/…). Циклы отсекаются.
# $1 — pathname из директивы Include (может содержать glob).
_ga_ssh_enqueue_include() {
    local raw="$1"
    local pattern f
    local -n _queue=$2
    local -n _seen=$3
    [[ -z "$raw" ]] && return 0
    if [[ "$raw" != /* ]]; then
        # sshd: пути без / считаются относительно /etc/ssh
        pattern="/etc/ssh/${raw}"
    else
        pattern="$raw"
    fi
    local _ng=0
    shopt -q nullglob || _ng=1
    shopt -s nullglob
    # pattern намеренно не в кавычках — раскрытие glob(7), как у sshd Include
    # shellcheck disable=SC2206
    local matches=( $pattern )
    ((_ng)) && shopt -u nullglob
    for f in "${matches[@]}"; do
        [[ -f "$f" && -r "$f" ]] || continue
        # canonical-ish key; достаточно для анти-цикла на типичных путях
        [[ -n "${_seen[$f]:-}" ]] && continue
        _queue+=("$f")
    done
}

# Порты sshd из конфига (иначе 22). Несколько Port= поддерживаются.
# Стартует с /etc/ssh/sshd_config и рекурсивно следует Include= (glob, ≤64 файлов).
ga_ssh_listen_ports() {
    local ports=()
    local conf p inc
    local -a queue=("/etc/ssh/sshd_config")
    local -A seen_files=()
    local max_files=64

    while ((${#queue[@]} > 0)); do
        conf="${queue[0]}"
        queue=("${queue[@]:1}")
        [[ -n "${seen_files[$conf]:-}" ]] && continue
        seen_files[$conf]=1
        ((${#seen_files[@]} > max_files)) && break
        [[ -r "$conf" ]] || continue

        while read -r p; do
            [[ "$p" =~ ^[0-9]+$ ]] || continue
            # bash: leading zeros → octal; 10# forces decimal (Port 08 etc.)
            ((10#$p >= 1 && 10#$p <= 65535)) || continue
            ports+=("$p")
        done < <(awk 'BEGIN{IGNORECASE=1} /^[[:space:]]*Port[[:space:]]+[0-9]+/ {print $2}' "$conf" 2>/dev/null || true)

        while read -r inc; do
            [[ -z "$inc" ]] && continue
            _ga_ssh_enqueue_include "$inc" queue seen_files
        done < <(awk 'BEGIN{IGNORECASE=1} /^[[:space:]]*Include[[:space:]]+/ {for (i=2; i<=NF; i++) print $i}' "$conf" 2>/dev/null || true)
    done

    if ((${#ports[@]} == 0)); then
        ports=(22)
    fi
    # unique, stable order
    printf '%s\n' "${ports[@]}" | awk 'NF && !seen[$0]++'
}

# До enable/reload: иначе default deny режет текущую SSH-сессию.
# Exit 0 — хотя бы одно правило SSH добавлено; иначе 1 (нельзя включать deny-all).
ga_ufw_allow_ssh() {
    local port ok=0 have22=0
    local -a ports=()
    mapfile -t ports < <(ga_ssh_listen_ports)
    for port in "${ports[@]}"; do
        [[ "$port" == "22" ]] && have22=1
    done
    # OpenSSH app profile → :22; только если sshd реально слушает 22.
    if ((have22)) && ufw app list 2>/dev/null | grep -qiE '^[[:space:]]*OpenSSH[[:space:]]*$'; then
        _ga_fw_log "UFW: allow OpenSSH"
        if ufw allow OpenSSH; then
            ok=1
        else
            _ga_fw_log "UFW: allow OpenSSH failed"
        fi
    fi
    for port in "${ports[@]}"; do
        [[ -z "$port" ]] && continue
        _ga_fw_log "UFW: allow ${port}/tcp (ssh)"
        if ufw allow "${port}/tcp"; then
            ok=1
        else
            _ga_fw_log "UFW: allow ${port}/tcp failed"
        fi
    done
    ((ok))
}

# Permanent-правила; вызывать до enable --now / reload.
# Exit 0 — хотя бы одно SSH-правило записано; иначе 1.
ga_firewalld_allow_ssh() {
    local port ok=0 have22=0
    local -a ports=()
    mapfile -t ports < <(ga_ssh_listen_ports)
    for port in "${ports[@]}"; do
        [[ "$port" == "22" ]] && have22=1
    done
    # service ssh → :22; не открываем, если в sshd только кастомный Port=.
    if ((have22)); then
        _ga_fw_log "firewalld: allow service ssh"
        if firewall-cmd --permanent --add-service=ssh; then
            ok=1
        else
            _ga_fw_log "firewalld: allow service ssh failed; try 22/tcp"
            if firewall-cmd --permanent --add-port=22/tcp; then
                ok=1
            else
                _ga_fw_log "firewalld: allow 22/tcp failed"
            fi
        fi
    fi
    for port in "${ports[@]}"; do
        [[ -z "$port" || "$port" == "22" ]] && continue
        _ga_fw_log "firewalld: allow ${port}/tcp (ssh)"
        if firewall-cmd --permanent --add-port="${port}/tcp"; then
            ok=1
        else
            _ga_fw_log "firewalld: allow ${port}/tcp failed"
        fi
    done
    ((ok))
}

# Список портов: 514 + extras из GA_CONNECTOR_EXTRA_PORTS.
ga_syslog_ports() {
    local ports=(514)
    local range="${GA_CONNECTOR_EXTRA_PORTS:-5514-5529}"
    range="${range// /}"
    if [[ -n "$range" ]]; then
        if [[ "$range" == *-* ]]; then
            local lo="${range%-*}"
            local hi="${range#*-}"
            local p
            for ((p=lo; p<=hi; p++)); do
                ports+=("$p")
            done
        else
            ports+=("$range")
        fi
    fi
    printf '%s\n' "${ports[@]}"
}

# Syslog :514 (+ extra connector ports). GA_SYSLOG_ALLOW_FROM=CIDR|IP — только этот источник; иначе any.
ga_ufw_allow_syslog() {
    local from="${GA_SYSLOG_ALLOW_FROM:-}"
    local port
    while read -r port; do
        [[ -z "$port" ]] && continue
        if [[ -n "$from" ]]; then
            _ga_fw_log "UFW: ${port}/tcp+udp только с ${from}"
            ufw allow from "$from" to any port "$port" proto tcp || true
            ufw allow from "$from" to any port "$port" proto udp || true
        else
            ufw allow "${port}/tcp" || true
            ufw allow "${port}/udp" || true
        fi
    done < <(ga_syslog_ports)
}

ga_firewalld_allow_syslog() {
    local from="${GA_SYSLOG_ALLOW_FROM:-}"
    local family="ipv4"
    local port
    while read -r port; do
        [[ -z "$port" ]] && continue
        if [[ -n "$from" ]]; then
            [[ "$from" == *:* ]] && family="ipv6"
            _ga_fw_log "firewalld: ${port}/tcp+udp только с ${from} (${family})"
            firewall-cmd --permanent --add-rich-rule="rule family=\"${family}\" source address=\"${from}\" port port=\"${port}\" protocol=\"tcp\" accept" || true
            firewall-cmd --permanent --add-rich-rule="rule family=\"${family}\" source address=\"${from}\" port port=\"${port}\" protocol=\"udp\" accept" || true
        else
            firewall-cmd --permanent --add-port="${port}/tcp" || true
            firewall-cmd --permanent --add-port="${port}/udp" || true
        fi
    done < <(ga_syslog_ports)
}

ga_ufw_remove_syslog() {
    local from="${GA_SYSLOG_ALLOW_FROM:-}"
    local port
    while read -r port; do
        [[ -z "$port" ]] && continue
        if [[ -n "$from" ]]; then
            _ga_fw_log "UFW: удаление ${port}/tcp+udp с ${from}"
            ufw delete allow from "$from" to any port "$port" proto tcp || true
            ufw delete allow from "$from" to any port "$port" proto udp || true
        else
            ufw delete allow "${port}/tcp" || true
            ufw delete allow "${port}/udp" || true
        fi
    done < <(ga_syslog_ports)
}

ga_firewalld_remove_syslog() {
    local from="${GA_SYSLOG_ALLOW_FROM:-}"
    local family="ipv4"
    local port
    while read -r port; do
        [[ -z "$port" ]] && continue
        if [[ -n "$from" ]]; then
            [[ "$from" == *:* ]] && family="ipv6"
            _ga_fw_log "firewalld: удаление ${port}/tcp+udp с ${from} (${family})"
            firewall-cmd --permanent --remove-rich-rule="rule family=\"${family}\" source address=\"${from}\" port port=\"${port}\" protocol=\"tcp\" accept" || true
            firewall-cmd --permanent --remove-rich-rule="rule family=\"${family}\" source address=\"${from}\" port port=\"${port}\" protocol=\"udp\" accept" || true
        else
            firewall-cmd --permanent --remove-port="${port}/tcp" || true
            firewall-cmd --permanent --remove-port="${port}/udp" || true
        fi
    done < <(ga_syslog_ports)
}
