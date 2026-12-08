# ASM-STRIKE — Pure x86_64 Linux Assembly Multiplayer 3D Shooter Server
# Zero libc, direct Linux syscalls, listens on port 7777 (0x1E61 -> htons 0x611E)
# Assemble: as --64 server.s -o server.o
# Link:     ld -s server.o -o asm-strike

.intel_syntax noprefix

# Linux x86_64 syscall numbers
.equ SYS_READ,          0
.equ SYS_WRITE,         1
.equ SYS_OPEN,          2
.equ SYS_CLOSE,         3
.equ SYS_RT_SIGACTION,  13
.equ SYS_SOCKET,        41
.equ SYS_ACCEPT,        43
.equ SYS_BIND,          49
.equ SYS_LISTEN,        50
.equ SYS_SETSOCKOPT,    54
.equ SYS_EXIT,          60
.equ SYS_CLOCK_GETTIME, 228

# Constants
.equ AF_INET,           2
.equ SOCK_STREAM,       1
.equ SOL_SOCKET,        1
.equ SO_REUSEADDR,      2
.equ SO_RCVTIMEO,       20
.equ O_RDONLY,          0
.equ SIGPIPE,           13
.equ CLOCK_MONOTONIC,   1

.equ MAX_PLAYERS,       32
.equ PLAYER_SIZE,       128
.equ PLAYER_TIMEOUT,    10

# Player struct offsets (128 bytes)
.equ P_ACTIVE,          0
.equ P_LAST_SEEN,       8
.equ P_TEAM,            16
.equ P_HP,              24
.equ P_KILLS,           32
.equ P_DEATHS,          40
.equ P_POS,             48      # 64 bytes: "x,y,z,yaw,pitch,alive"
.equ P_NAME,            112     # 16 bytes: player name

.section .rodata

banner:
    .ascii "\n====================================================\n"
    .ascii "  ASM-STRIKE :: x86_64 Assembly 3D Shooter Server\n"
    .ascii "  Listening on http://0.0.0.0:7777\n"
    .ascii "  Zero libc | Pure Linux Syscalls | Fixed RAM\n"
    .ascii "====================================================\n\n"
banner_len = . - banner

err_sock_msg:
    .ascii "Error: failed to initialize/bind socket on port 7777\n"
err_sock_len = . - err_sock_msg

# Routes
route_root:       .asciz "GET / "
route_index:      .asciz "GET /index.html "
route_css:        .asciz "GET /style.css "
route_maps:       .asciz "GET /maps.js "
route_game:       .asciz "GET /game.js "
route_api_stats:  .asciz "GET /api/stats"
route_api_join:   .asciz "POST /api/join"
route_api_sync:   .asciz "POST /api/sync"
route_api_hit:    .asciz "POST /api/hit"
route_api_map:    .asciz "POST /api/map"
route_api_reset:  .asciz "POST /api/reset"
route_options:    .asciz "OPTIONS "

# File paths
path_index:       .asciz "public/index.html"
path_css:         .asciz "public/style.css"
path_maps:        .asciz "public/maps.js"
path_game:        .asciz "public/game.js"

# Content types
ct_html:          .asciz "text/html; charset=utf-8"
ct_css:           .asciz "text/css; charset=utf-8"
ct_js:            .asciz "application/javascript; charset=utf-8"
ct_text:          .asciz "text/plain; charset=utf-8"

# HTTP response fragments
http_200_pre:     .asciz "HTTP/1.1 200 OK\r\nContent-Type: "
http_cl:          .asciz "\r\nContent-Length: "
http_hdr_end:     .asciz "\r\nCache-Control: no-cache\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n"

http_204:
    .ascii "HTTP/1.1 204 No Content\r\nAccess-Control-Allow-Origin: *\r\n"
    .ascii "Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n"
    .ascii "Access-Control-Allow-Headers: Content-Type\r\nConnection: close\r\n\r\n"
http_204_len = . - http_204

http_404:
    .ascii "HTTP/1.1 404 Not Found\r\nContent-Type: text/plain\r\nContent-Length: 9\r\nConnection: close\r\n\r\nNot Found"
http_404_len = . - http_404

str_meta:         .asciz "META|"
str_p:            .asciz "P|"
str_ok:           .asciz "OK|"
str_full:         .asciz "FULL"
str_default_pos:  .asciz "0,2,0,0,0,1"
str_default_name: .asciz "Soldier"
str_default_map:  .asciz "bunker"

.section .data

.align 4
sockaddr_in:
    .word AF_INET               # sin_family = AF_INET (2)
    .word 0x611E                # sin_port = htons(7777) -> 7777 = 0x1E61
    .long 0                     # sin_addr = INADDR_ANY (0.0.0.0)
    .quad 0                     # padding

opt_one:
    .long 1

.align 8
rcv_timeo:
    .quad 2                     # tv_sec = 2 seconds
    .quad 0                     # tv_usec = 0

sig_ign_act:
    .quad 1                     # sa_handler = SIG_IGN (1)
    .quad 0x04000000            # sa_flags = SA_RESTORER
    .quad 0                     # sa_restorer
    .quad 0                     # sa_mask

.section .bss

.align 8
server_fd:        .skip 8
client_fd:        .skip 8
start_time:       .skip 8
req_count:        .skip 8
red_score:        .skip 8
blue_score:       .skip 8
ts_buf:           .skip 16      # struct timespec { tv_sec, tv_nsec }
current_map:      .skip 32

.align 16
players:          .skip (MAX_PLAYERS * PLAYER_SIZE)

.align 16
req_buf:          .skip 8192
hdr_buf:          .skip 512
resp_buf:         .skip 16384
file_buf:         .skip 131072  # 128 KB static file buffer

.section .text
.global _start

_start:
    # Ignore SIGPIPE so closed client sockets don't terminate the server
    mov rax, SYS_RT_SIGACTION
    mov rdi, SIGPIPE
    lea rsi, [rip + sig_ign_act]
    xor rdx, rdx
    mov r10, 8
    syscall

    # Initialize default map = "bunker"
    lea rdi, [rip + current_map]
    lea rsi, [rip + str_default_map]
    mov rdx, 31
    call copy_cstr_limit

    # Record start time
    call get_now
    mov [rip + start_time], rax

    # Create TCP socket
    mov rax, SYS_SOCKET
    mov rdi, AF_INET
    mov rsi, SOCK_STREAM
    xor rdx, rdx
    syscall
    test rax, rax
    js fatal_sock
    mov [rip + server_fd], rax

    # setsockopt(SO_REUSEADDR)
    mov rax, SYS_SETSOCKOPT
    mov rdi, [rip + server_fd]
    mov rsi, SOL_SOCKET
    mov rdx, SO_REUSEADDR
    lea r10, [rip + opt_one]
    mov r8, 4
    syscall

    # bind(server_fd, &sockaddr_in, 16)
    mov rax, SYS_BIND
    mov rdi, [rip + server_fd]
    lea rsi, [rip + sockaddr_in]
    mov rdx, 16
    syscall
    test rax, rax
    js fatal_sock

    # listen(server_fd, 64)
    mov rax, SYS_LISTEN
    mov rdi, [rip + server_fd]
    mov rsi, 64
    syscall
    test rax, rax
    js fatal_sock

    # Print startup banner to stdout
    mov rax, SYS_WRITE
    mov rdi, 1
    lea rsi, [rip + banner]
    mov rdx, banner_len
    syscall

accept_loop:
    mov rax, SYS_ACCEPT
    mov rdi, [rip + server_fd]
    xor rsi, rsi
    xor rdx, rdx
    syscall
    test rax, rax
    js accept_loop
    mov [rip + client_fd], rax

    # Set 2-second receive timeout on client socket (protects against slow connections)
    mov rax, SYS_SETSOCKOPT
    mov rdi, [rip + client_fd]
    mov rsi, SOL_SOCKET
    mov rdx, SO_RCVTIMEO
    lea r10, [rip + rcv_timeo]
    mov r8, 16
    syscall

    # Increment total request counter
    inc qword ptr [rip + req_count]

    # Read HTTP request
    mov rax, SYS_READ
    mov rdi, [rip + client_fd]
    lea rsi, [rip + req_buf]
    mov rdx, 8190
    syscall
    test rax, rax
    jle close_client

    # Null-terminate request buffer
    lea rbx, [rip + req_buf]
    mov byte ptr [rbx + rax], 0
    mov r12, rax                # r12 = bytes read

    # Route dispatch
    lea rdi, [rip + req_buf]
    lea rsi, [rip + route_options]
    call starts_with
    test rax, rax
    jnz handle_options

    lea rdi, [rip + req_buf]
    lea rsi, [rip + route_root]
    call starts_with
    test rax, rax
    jnz serve_index

    lea rdi, [rip + req_buf]
    lea rsi, [rip + route_index]
    call starts_with
    test rax, rax
    jnz serve_index

    lea rdi, [rip + req_buf]
    lea rsi, [rip + route_css]
    call starts_with
    test rax, rax
    jnz serve_css

    lea rdi, [rip + req_buf]
    lea rsi, [rip + route_maps]
    call starts_with
    test rax, rax
    jnz serve_maps

    lea rdi, [rip + req_buf]
    lea rsi, [rip + route_game]
    call starts_with
    test rax, rax
    jnz serve_game

    lea rdi, [rip + req_buf]
    lea rsi, [rip + route_api_stats]
    call starts_with
    test rax, rax
    jnz handle_api_stats

    lea rdi, [rip + req_buf]
    lea rsi, [rip + route_api_join]
    call starts_with
    test rax, rax
    jnz handle_api_join

    lea rdi, [rip + req_buf]
    lea rsi, [rip + route_api_sync]
    call starts_with
    test rax, rax
    jnz handle_api_sync

    lea rdi, [rip + req_buf]
    lea rsi, [rip + route_api_hit]
    call starts_with
    test rax, rax
    jnz handle_api_hit

    lea rdi, [rip + req_buf]
    lea rsi, [rip + route_api_map]
    call starts_with
    test rax, rax
    jnz handle_api_map

    lea rdi, [rip + req_buf]
    lea rsi, [rip + route_api_reset]
    call starts_with
    test rax, rax
    jnz handle_api_reset

    # 404 Not Found
    mov rdi, [rip + client_fd]
    lea rsi, [rip + http_404]
    mov rdx, http_404_len
    call write_all
    jmp close_client

handle_options:
    mov rdi, [rip + client_fd]
    lea rsi, [rip + http_204]
    mov rdx, http_204_len
    call write_all
    jmp close_client

serve_index:
    lea rdi, [rip + path_index]
    lea rsi, [rip + ct_html]
    call send_static_file
    jmp close_client

serve_css:
    lea rdi, [rip + path_css]
    lea rsi, [rip + ct_css]
    call send_static_file
    jmp close_client

serve_maps:
    lea rdi, [rip + path_maps]
    lea rsi, [rip + ct_js]
    call send_static_file
    jmp close_client

serve_game:
    lea rdi, [rip + path_game]
    lea rsi, [rip + ct_js]
    call send_static_file
    jmp close_client

# ==============================================================================
# GET /api/stats -> req_count|uptime|active_players|red_score|blue_score|map
# ==============================================================================
handle_api_stats:
    call prune_players
    call count_active_players
    mov r13, rax                # r13 = active count

    lea rdi, [rip + resp_buf]
    mov rax, [rip + req_count]
    call append_u64
    mov byte ptr [rdi], '|'
    inc rdi

    call get_now
    sub rax, [rip + start_time]
    call append_u64
    mov byte ptr [rdi], '|'
    inc rdi

    mov rax, r13
    call append_u64
    mov byte ptr [rdi], '|'
    inc rdi

    mov rax, [rip + red_score]
    call append_u64
    mov byte ptr [rdi], '|'
    inc rdi

    mov rax, [rip + blue_score]
    call append_u64
    mov byte ptr [rdi], '|'
    inc rdi

    lea rsi, [rip + current_map]
    call append_cstr

    lea rsi, [rip + resp_buf]
    sub rdi, rsi                # length
    mov rdx, rdi
    lea rdi, [rip + ct_text]
    call send_text_response
    jmp close_client

# ==============================================================================
# POST /api/join  body: "team|name" -> "id|team|current_map"
# ==============================================================================
handle_api_join:
    call prune_players
    call find_http_body
    mov r13, rax                # r13 = body ptr

    # Parse team (0 or 1)
    mov rdi, r13
    call parse_u64
    and rax, 1
    mov r14, rax                # r14 = team
    # Advance rdi past '|'
    cmp byte ptr [rdi], '|'
    jne .join_no_name
    inc rdi
    mov r15, rdi                # r15 = name ptr
    jmp .join_find_slot
.join_no_name:
    lea r15, [rip + str_default_name]

.join_find_slot:
    xor rcx, rcx
    lea rbx, [rip + players]
.join_loop:
    cmp rcx, MAX_PLAYERS
    jge .join_full
    cmp qword ptr [rbx + P_ACTIVE], 0
    je .join_found
    add rbx, PLAYER_SIZE
    inc rcx
    jmp .join_loop

.join_full:
    lea rsi, [rip + str_full]
    mov rdx, 4
    lea rdi, [rip + ct_text]
    call send_text_response
    jmp close_client

.join_found:
    # rcx = slot id, rbx = player ptr
    mov qword ptr [rbx + P_ACTIVE], 1
    call get_now
    mov [rbx + P_LAST_SEEN], rax
    mov [rbx + P_TEAM], r14
    mov qword ptr [rbx + P_HP], 100
    mov qword ptr [rbx + P_KILLS], 0
    mov qword ptr [rbx + P_DEATHS], 0

    # Default pos
    push rcx
    lea rdi, [rbx + P_POS]
    lea rsi, [rip + str_default_pos]
    mov rdx, 63
    call copy_cstr_limit

    # Sanitized player name (max 15 chars, stop at control chars or '|')
    lea rdi, [rbx + P_NAME]
    mov rsi, r15
    mov rdx, 15
    call copy_safe_token
    # If empty name, set default
    cmp byte ptr [rbx + P_NAME], 0
    jne .join_name_ok
    lea rdi, [rbx + P_NAME]
    lea rsi, [rip + str_default_name]
    mov rdx, 15
    call copy_cstr_limit
.join_name_ok:
    pop rcx

    # Build response: "id|team|current_map"
    lea rdi, [rip + resp_buf]
    mov rax, rcx
    call append_u64
    mov byte ptr [rdi], '|'
    inc rdi
    mov rax, r14
    call append_u64
    mov byte ptr [rdi], '|'
    inc rdi
    lea rsi, [rip + current_map]
    call append_cstr

    lea rsi, [rip + resp_buf]
    sub rdi, rsi
    mov rdx, rdi
    lea rdi, [rip + ct_text]
    call send_text_response
    jmp close_client

# ==============================================================================
# POST /api/sync  body: "id|x,y,z,yaw,pitch,alive"
# Returns:
# META|red|blue|reqs|uptime|map|hp|kills|deaths
# P|id|team|hp|kills|deaths|name|x,y,z,yaw,pitch,alive
# ==============================================================================
handle_api_sync:
    call prune_players
    call find_http_body
    mov rdi, rax
    call parse_u64
    mov r13, rax                # r13 = player id

    # Validate id < MAX_PLAYERS
    cmp r13, MAX_PLAYERS
    jae .sync_build_resp

    # Compute player pointer: rbx = players + id * 128
    mov rbx, r13
    shl rbx, 7
    lea r14, [rip + players]
    add rbx, r14

    cmp qword ptr [rbx + P_ACTIVE], 1
    jne .sync_build_resp

    # Update last_seen
    push rdi
    call get_now
    mov [rbx + P_LAST_SEEN], rax
    pop rdi

    # If next char is '|', copy pos_str
    cmp byte ptr [rdi], '|'
    jne .sync_build_resp
    inc rdi
    mov rsi, rdi
    lea rdi, [rbx + P_POS]
    mov rdx, 63
    call copy_safe_token

.sync_build_resp:
    lea rdi, [rip + resp_buf]
    lea rsi, [rip + str_meta]
    call append_cstr

    mov rax, [rip + red_score]
    call append_u64
    mov byte ptr [rdi], '|'
    inc rdi

    mov rax, [rip + blue_score]
    call append_u64
    mov byte ptr [rdi], '|'
    inc rdi

    mov rax, [rip + req_count]
    call append_u64
    mov byte ptr [rdi], '|'
    inc rdi

    call get_now
    sub rax, [rip + start_time]
    call append_u64
    mov byte ptr [rdi], '|'
    inc rdi

    lea rsi, [rip + current_map]
    call append_cstr
    mov byte ptr [rdi], '|'
    inc rdi

    # Append self hp|kills|deaths
    cmp r13, MAX_PLAYERS
    jae .sync_zero_self
    mov rbx, r13
    shl rbx, 7
    lea r14, [rip + players]
    add rbx, r14
    mov rax, [rbx + P_HP]
    call append_u64
    mov byte ptr [rdi], '|'
    inc rdi
    mov rax, [rbx + P_KILLS]
    call append_u64
    mov byte ptr [rdi], '|'
    inc rdi
    mov rax, [rbx + P_DEATHS]
    call append_u64
    jmp .sync_meta_nl

.sync_zero_self:
    mov byte ptr [rdi], '1'
    mov byte ptr [rdi+1], '0'
    mov byte ptr [rdi+2], '0'
    mov byte ptr [rdi+3], '|'
    mov byte ptr [rdi+4], '0'
    mov byte ptr [rdi+5], '|'
    mov byte ptr [rdi+6], '0'
    add rdi, 7

.sync_meta_nl:
    mov byte ptr [rdi], '\n'
    inc rdi

    # List all active players
    xor rcx, rcx
    lea rbx, [rip + players]
.sync_ploop:
    cmp rcx, MAX_PLAYERS
    jge .sync_done
    cmp qword ptr [rbx + P_ACTIVE], 1
    jne .sync_pnext

    lea rsi, [rip + str_p]
    call append_cstr

    mov rax, rcx
    call append_u64
    mov byte ptr [rdi], '|'
    inc rdi

    mov rax, [rbx + P_TEAM]
    call append_u64
    mov byte ptr [rdi], '|'
    inc rdi

    mov rax, [rbx + P_HP]
    call append_u64
    mov byte ptr [rdi], '|'
    inc rdi

    mov rax, [rbx + P_KILLS]
    call append_u64
    mov byte ptr [rdi], '|'
    inc rdi

    mov rax, [rbx + P_DEATHS]
    call append_u64
    mov byte ptr [rdi], '|'
    inc rdi

    lea rsi, [rbx + P_NAME]
    call append_cstr
    mov byte ptr [rdi], '|'
    inc rdi

    lea rsi, [rbx + P_POS]
    call append_cstr

    mov byte ptr [rdi], '\n'
    inc rdi

.sync_pnext:
    add rbx, PLAYER_SIZE
    inc rcx
    jmp .sync_ploop

.sync_done:
    lea rsi, [rip + resp_buf]
    sub rdi, rsi
    mov rdx, rdi
    lea rdi, [rip + ct_text]
    call send_text_response
    jmp close_client

# ==============================================================================
# POST /api/hit  body: "attacker_id|victim_id|damage" -> "OK|victim_hp|killed"
# ==============================================================================
handle_api_hit:
    call find_http_body
    mov rdi, rax
    call parse_u64
    mov r13, rax                # r13 = attacker_id
    cmp byte ptr [rdi], '|'
    jne .hit_bad
    inc rdi
    call parse_u64
    mov r14, rax                # r14 = victim_id
    cmp byte ptr [rdi], '|'
    jne .hit_bad
    inc rdi
    call parse_u64
    mov r15, rax                # r15 = damage

    # Validate bounds
    cmp r13, MAX_PLAYERS
    jae .hit_bad
    cmp r14, MAX_PLAYERS
    jae .hit_bad
    cmp r15, 100
    jbe .hit_dmg_ok
    mov r15, 100
.hit_dmg_ok:

    mov rbx, r14
    shl rbx, 7
    lea rcx, [rip + players]
    add rbx, rcx                # rbx = victim ptr

    cmp qword ptr [rbx + P_ACTIVE], 1
    jne .hit_bad

    xor r8, r8                  # r8 = killed flag (0)
    mov rax, [rbx + P_HP]
    cmp rax, r15
    ja .hit_survive

    # Victim killed!
    mov r8, 1
    mov qword ptr [rbx + P_HP], 100     # instant respawn HP
    inc qword ptr [rbx + P_DEATHS]

    # Credit attacker & team
    mov r9, r13
    shl r9, 7
    lea rcx, [rip + players]
    add r9, rcx                 # r9 = attacker ptr
    inc qword ptr [r9 + P_KILLS]
    cmp qword ptr [r9 + P_TEAM], 0
    jne .hit_blue_pt
    inc qword ptr [rip + red_score]
    jmp .hit_reply
.hit_blue_pt:
    inc qword ptr [rip + blue_score]
    jmp .hit_reply

.hit_survive:
    sub rax, r15
    mov [rbx + P_HP], rax

.hit_reply:
    lea rdi, [rip + resp_buf]
    lea rsi, [rip + str_ok]
    call append_cstr
    mov rax, [rbx + P_HP]
    call append_u64
    mov byte ptr [rdi], '|'
    inc rdi
    mov rax, r8
    call append_u64

    lea rsi, [rip + resp_buf]
    sub rdi, rsi
    mov rdx, rdi
    lea rdi, [rip + ct_text]
    call send_text_response
    jmp close_client

.hit_bad:
    lea rdi, [rip + resp_buf]
    lea rsi, [rip + str_ok]
    call append_cstr
    mov byte ptr [rdi], '0'
    mov byte ptr [rdi+1], '|'
    mov byte ptr [rdi+2], '0'
    add rdi, 3
    lea rsi, [rip + resp_buf]
    sub rdi, rsi
    mov rdx, rdi
    lea rdi, [rip + ct_text]
    call send_text_response
    jmp close_client

# ==============================================================================
# POST /api/map  body: "map_id" -> "OK|map_id"
# ==============================================================================
handle_api_map:
    call find_http_body
    mov rsi, rax
    lea rdi, [rip + current_map]
    mov rdx, 30
    call copy_safe_token
    cmp byte ptr [rip + current_map], 0
    jne .map_ok
    lea rdi, [rip + current_map]
    lea rsi, [rip + str_default_map]
    mov rdx, 30
    call copy_cstr_limit
.map_ok:
    lea rdi, [rip + resp_buf]
    lea rsi, [rip + str_ok]
    call append_cstr
    lea rsi, [rip + current_map]
    call append_cstr

    lea rsi, [rip + resp_buf]
    sub rdi, rsi
    mov rdx, rdi
    lea rdi, [rip + ct_text]
    call send_text_response
    jmp close_client

# ==============================================================================
# POST /api/reset -> resets team scores
# ==============================================================================
handle_api_reset:
    mov qword ptr [rip + red_score], 0
    mov qword ptr [rip + blue_score], 0
    lea rdi, [rip + resp_buf]
    lea rsi, [rip + str_ok]
    call append_cstr
    mov byte ptr [rdi], '1'
    inc rdi
    lea rsi, [rip + resp_buf]
    sub rdi, rsi
    mov rdx, rdi
    lea rdi, [rip + ct_text]
    call send_text_response
    jmp close_client

close_client:
    mov rax, SYS_CLOSE
    mov rdi, [rip + client_fd]
    syscall
    jmp accept_loop

fatal_sock:
    mov rax, SYS_WRITE
    mov rdi, 2
    lea rsi, [rip + err_sock_msg]
    mov rdx, err_sock_len
    syscall
    mov rax, SYS_EXIT
    mov rdi, 1
    syscall

# ==============================================================================
# HELPER FUNCTIONS
# ==============================================================================

# get_now() -> rax = monotonic seconds (preserves rcx, r11, rdi, rsi)
get_now:
    push rcx
    push r11
    push rdi
    push rsi
    mov rax, SYS_CLOCK_GETTIME
    mov rdi, CLOCK_MONOTONIC
    lea rsi, [rip + ts_buf]
    syscall
    mov rax, [rip + ts_buf]
    pop rsi
    pop rdi
    pop r11
    pop rcx
    ret

# prune_players() -> deactivates players silent for > PLAYER_TIMEOUT seconds
prune_players:
    push rbx
    push rcx
    push rdx
    call get_now
    mov rdx, rax                # rdx = now
    xor rcx, rcx
    lea rbx, [rip + players]
.prune_loop:
    cmp rcx, MAX_PLAYERS
    jge .prune_done
    cmp qword ptr [rbx + P_ACTIVE], 1
    jne .prune_next
    mov rax, rdx
    sub rax, [rbx + P_LAST_SEEN]
    cmp rax, PLAYER_TIMEOUT
    jle .prune_next
    mov qword ptr [rbx + P_ACTIVE], 0
.prune_next:
    add rbx, PLAYER_SIZE
    inc rcx
    jmp .prune_loop
.prune_done:
    pop rdx
    pop rcx
    pop rbx
    ret

# count_active_players() -> rax = count
count_active_players:
    push rbx
    push rcx
    xor rax, rax
    xor rcx, rcx
    lea rbx, [rip + players]
.cnt_loop:
    cmp rcx, MAX_PLAYERS
    jge .cnt_done
    cmp qword ptr [rbx + P_ACTIVE], 1
    jne .cnt_next
    inc rax
.cnt_next:
    add rbx, PLAYER_SIZE
    inc rcx
    jmp .cnt_loop
.cnt_done:
    pop rcx
    pop rbx
    ret

# send_static_file(rdi=path, rsi=content_type)
send_static_file:
    push r12
    push r13
    push r14
    mov r13, rsi                # content_type

    mov rax, SYS_OPEN
    # rdi already path
    mov rsi, O_RDONLY
    xor rdx, rdx
    syscall
    test rax, rax
    js .ssf_404
    mov r12, rax                # file fd

    # Read entire file into file_buf
    xor r14, r14                # total bytes read
.ssf_read_loop:
    mov rax, SYS_READ
    mov rdi, r12
    lea rsi, [rip + file_buf]
    add rsi, r14
    mov rdx, 131072
    sub rdx, r14
    jle .ssf_read_done
    syscall
    test rax, rax
    jle .ssf_read_done
    add r14, rax
    jmp .ssf_read_loop

.ssf_read_done:
    mov rax, SYS_CLOSE
    mov rdi, r12
    syscall

    # Send headers + body
    mov rdi, r13                # content_type
    lea rsi, [rip + file_buf]
    mov rdx, r14
    call send_text_response
    jmp .ssf_end

.ssf_404:
    mov rdi, [rip + client_fd]
    lea rsi, [rip + http_404]
    mov rdx, http_404_len
    call write_all
.ssf_end:
    pop r14
    pop r13
    pop r12
    ret

# send_text_response(rdi=content_type, rsi=body_ptr, rdx=body_len)
send_text_response:
    push r12
    push r13
    push r14
    mov r12, rdi                # content_type
    mov r13, rsi                # body_ptr
    mov r14, rdx                # body_len

    # Format headers into hdr_buf
    lea rdi, [rip + hdr_buf]
    lea rsi, [rip + http_200_pre]
    call append_cstr
    mov rsi, r12
    call append_cstr
    lea rsi, [rip + http_cl]
    call append_cstr
    mov rax, r14
    call append_u64
    lea rsi, [rip + http_hdr_end]
    call append_cstr

    # Write headers
    lea rsi, [rip + hdr_buf]
    sub rdi, rsi
    mov rdx, rdi
    mov rdi, [rip + client_fd]
    call write_all

    # Write body
    test r14, r14
    jz .str_done
    mov rdi, [rip + client_fd]
    mov rsi, r13
    mov rdx, r14
    call write_all
.str_done:
    pop r14
    pop r13
    pop r12
    ret

# write_all(rdi=fd, rsi=buf, rdx=len)
write_all:
    push rbx
    push r12
    push r13
    mov rbx, rdi
    mov r12, rsi
    mov r13, rdx
.wa_loop:
    test r13, r13
    jle .wa_done
    mov rax, SYS_WRITE
    mov rdi, rbx
    mov rsi, r12
    mov rdx, r13
    syscall
    test rax, rax
    jle .wa_done
    add r12, rax
    sub r13, rax
    jmp .wa_loop
.wa_done:
    pop r13
    pop r12
    pop rbx
    ret

# starts_with(rdi=haystack, rsi=prefix) -> rax = 1 if match else 0
starts_with:
.sw_loop:
    mov al, byte ptr [rsi]
    test al, al
    jz .sw_yes
    cmp al, byte ptr [rdi]
    jne .sw_no
    inc rdi
    inc rsi
    jmp .sw_loop
.sw_yes:
    mov rax, 1
    ret
.sw_no:
    xor rax, rax
    ret

# find_http_body() -> rax = pointer after "\r\n\r\n" in req_buf (or end)
find_http_body:
    lea rax, [rip + req_buf]
.fhb_loop:
    cmp byte ptr [rax], 0
    je .fhb_done
    cmp dword ptr [rax], 0x0A0D0A0D     # "\r\n\r\n" little-endian
    je .fhb_found
    inc rax
    jmp .fhb_loop
.fhb_found:
    add rax, 4
.fhb_done:
    ret

# parse_u64(rdi=str) -> rax=value, rdi=advanced past digits
parse_u64:
    xor rax, rax
.pu_loop:
    movzx rcx, byte ptr [rdi]
    sub rcx, '0'
    cmp rcx, 9
    ja .pu_done
    imul rax, rax, 10
    add rax, rcx
    inc rdi
    jmp .pu_loop
.pu_done:
    ret

# append_u64(rdi=dst, rax=val) -> rdi=advanced dst
append_u64:
    push rbx
    push rcx
    push rdx
    sub rsp, 32
    lea rbx, [rsp + 31]
    mov byte ptr [rbx], 0
    mov rcx, 10
    test rax, rax
    jnz .au_div
    dec rbx
    mov byte ptr [rbx], '0'
    jmp .au_copy
.au_div:
    test rax, rax
    jz .au_copy
    xor rdx, rdx
    div rcx
    add dl, '0'
    dec rbx
    mov byte ptr [rbx], dl
    jmp .au_div
.au_copy:
    mov al, byte ptr [rbx]
    test al, al
    jz .au_done
    mov byte ptr [rdi], al
    inc rdi
    inc rbx
    jmp .au_copy
.au_done:
    add rsp, 32
    pop rdx
    pop rcx
    pop rbx
    ret

# append_cstr(rdi=dst, rsi=src) -> rdi=advanced dst
append_cstr:
.ac_loop:
    mov al, byte ptr [rsi]
    test al, al
    jz .ac_done
    mov byte ptr [rdi], al
    inc rdi
    inc rsi
    jmp .ac_loop
.ac_done:
    ret

# copy_cstr_limit(rdi=dst, rsi=src, rdx=max_chars)
copy_cstr_limit:
    test rdx, rdx
    jz .ccl_term
.ccl_loop:
    mov al, byte ptr [rsi]
    test al, al
    jz .ccl_term
    mov byte ptr [rdi], al
    inc rdi
    inc rsi
    dec rdx
    jnz .ccl_loop
.ccl_term:
    mov byte ptr [rdi], 0
    ret

# copy_safe_token(rdi=dst, rsi=src, rdx=max_chars)
# Copies printable ASCII except '|', '\r', '\n'
copy_safe_token:
    test rdx, rdx
    jz .cst_term
.cst_loop:
    mov al, byte ptr [rsi]
    cmp al, 32
    jb .cst_term
    cmp al, 126
    ja .cst_term
    cmp al, '|'
    je .cst_term
    mov byte ptr [rdi], al
    inc rdi
    inc rsi
    dec rdx
    jnz .cst_loop
.cst_term:
    mov byte ptr [rdi], 0
    ret
