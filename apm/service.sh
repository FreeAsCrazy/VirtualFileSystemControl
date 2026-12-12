#!/system/bin/sh
# KPM可用时，读取rules.json，把source=custom的规则重新通过/proc/VirtualFileSystem写入KPM内存

MODDIR=${0%/*}
KPM_PROC="/proc/VirtualFileSystem"
RULES_JSON="$MODDIR/data/rules.json"

# KPM 或规则文件不存在则直接退出
[ -e "$KPM_PROC" ] || exit 0
[ -f "$RULES_JSON" ] || exit 0

# 转义双引号和反斜杠，供 VFS 分词器使用
escape_dq() {
    printf '%s' "$1" | sed 's/[\\"]/\\&/g'
}

# 从单行 JSON 对象中取字符串字段
get_str() {
    printf '%s' "$1" | sed -n "s/.*\"$2\":\"\\([^\"]*\\)\".*/\\1/p"
}

# 从单行 JSON 对象中取原始字段
get_raw() {
    printf '%s' "$1" | sed -n "s/.*\"$2\":\\([^,}]*\\).*/\\1/p"
}

# 写入一条 add 规则
add_rule() {
    mode=$1
    original_path=$2
    new_path=$3
    uid=$4
    uid_except=$5

    original_esc=$(escape_dq "$original_path")
    uid_opt=""
    [ -n "$uid" ] && uid_opt=" --uid $uid"
    [ -n "$uid_except" ] && uid_opt="$uid_opt --uid-except $uid_except"

    if [ "$mode" = "hide" ]; then
        printf 'add --%s%s "%s"\n' "$mode" "$uid_opt" "$original_esc" > "$KPM_PROC" 2>/dev/null || true
    else
        new_esc=$(escape_dq "$new_path")
        printf 'add --%s%s "%s" "%s"\n' "$mode" "$uid_opt" "$original_esc" "$new_esc" > "$KPM_PROC" 2>/dev/null || true
    fi
}

while IFS= read -r line; do
    action=$(get_str "$line" action)
    [ "$action" = "add" ] || continue

    source=$(get_str "$line" source)
    [ -n "$source" ] || source="custom"
    [ "$source" = "custom" ] || continue

    mode=$(get_str "$line" mode)
    original_path=$(get_str "$line" original_path)
    new_path=$(get_str "$line" new_path)
    uid=$(get_raw "$line" uid)
    uid_except=$(get_raw "$line" uid_except)

    [ "$uid" = "null" ] && uid=""
    [ "$uid_except" = "null" ] && uid_except=""
    uid=${uid#\"}
    uid=${uid%\"}
    uid_except=${uid_except#\"}
    uid_except=${uid_except%\"}

    [ -n "$original_path" ] || continue
    case "$mode" in
        merge|replace)
            [ -n "$new_path" ] || continue
            ;;
        hide)
            ;;
        *)
            continue
            ;;
    esac
    if [ -n "$uid_except" ] && [ -z "$uid" ]; then
        continue
    fi

    add_rule "$mode" "$original_path" "$new_path" "$uid" "$uid_except"
done < "$RULES_JSON"
