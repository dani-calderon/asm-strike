# ASM-STRIKE v2 — Pure x86_64 Linux Assembly Epoll + RFC 6455 WebSocket Server
# Zero libc | Direct Linux Syscalls | SHA-1 + Base64 + WebSocket Framing in ASM
# Listens on port 7777 (0x1E61 -> htons 0x611E)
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
.equ SYS_EPOLL_WAIT,    232
.equ SYS_EPOLL_CTL,     233
.equ SYS_EPOLL_CREATE1, 291

# Constants
.equ AF_INET,           2
.equ SOCK_STREAM,       1
.equ SOL_SOCKET,        1
.equ SO_REUSEADDR,      2
.equ SO_RCVTIMEO,       20
.equ O_RDONLY,          0
.equ SIGPIPE,           13
.equ CLOCK_MONOTONIC,   1

.equ EPOLL_CTL_ADD,     1
.equ EPOLL_CTL_DEL,     2
.equ EPOLLIN,           0x001
.equ EPOLLERR,          0x008
.equ EPOLLHUP,          0x010
.equ EPOLLRDHUP,        0x2000

.equ MAX_PLAYERS,       32
.equ PLAYER_SIZE,       128
.equ MAX_FD_MAP,        1024
.equ TICK_MS,           50      # 20 Hz WebSocket game state broadcast

# Player struct offsets (128 bytes)
.equ P_ACTIVE,          0
.equ P_FD,              8
.equ P_TEAM,            16
.equ P_HP,              24
.equ P_KILLS,           32
.equ P_DEATHS,          40
.equ P_POS,             48      # 64 bytes: "x,y,z,yaw,pitch,alive"
.equ P_NAME,            112     # 16 bytes: player name

.section .rodata

banner:
    .ascii "\n===========================================================\n"
    .ascii "  ASM-STRIKE v2 :: x86_64 Assembly Epoll + WebSocket Server\n"
    .ascii "  Listening on http://0.0.0.0:7777 (HTTP + WS /ws)\n"
    .ascii "  Zero libc | Pure Linux Syscalls | 20 Hz Tick | Fixed RAM\n"
    .ascii "===========================================================\n\n"
banner_len = . - banner

err_sock_msg:
    .ascii "Error: failed to initialize/bind socket on port 7777\n"
err_sock_len = . - err_sock_msg

# Routes
route_ws:         .asciz "GET /ws"
route_root:       .asciz "GET / "
route_index:      .asciz "GET /index.html "
route_css:        .asciz "GET /style.css "
route_maps:       .asciz "GET /maps.js "
route_game:       .asciz "GET /game.js "
route_api_stats:  .asciz "GET /api/stats"
route_api_reset:  .asciz "POST /api/reset"
route_options:    .asciz "OPTIONS "

# Static file paths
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

http_101_pre:
    .asciz "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: "
http_101_end:
    .asciz "\r\n\r\n"

http_204:
    .ascii "HTTP/1.1 204 No Content\r\nAccess-Control-Allow-Origin: *\r\n"
    .ascii "Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n"
    .ascii "Access-Control-Allow-Headers: Content-Type\r\nConnection: close\r\n\r\n"
http_204_len = . - http_204

http_404:
    .ascii "HTTP/1.1 404 Not Found\r\nContent-Type: text/plain\r\nContent-Length: 9\r\nConnection: close\r\n\r\nNot Found"
http_404_len = . - http_404

# WebSocket RFC 6455 constants
ws_key_hdr:       .asciz "sec-websocket-key:"
ws_guid:          .asciz "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
b64_table:        .ascii "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"

ws_pong_frame:    .byte 0x8A, 0x00

# Protocol strings
str_id_pre:       .asciz "ID|"
str_meta:         .asciz "META|"
str_p:            .asciz "P|"
str_k:            .asciz "K|"
str_ok:           .asciz "OK|1"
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
    .quad 1                     # tv_sec = 1 second
    .quad 0                     # tv_usec = 0

sig_ign_act:
    .quad 1                     # sa_handler = SIG_IGN
    .quad 0x04000000            # SA_RESTORER
    .quad 0
    .quad 0

.section .bss

.align 8
server_fd:        .skip 8
ep_fd:            .skip 8
client_fd:        .skip 8
start_time:       .skip 8
last_tick_ms:     .skip 8
msg_count:        .skip 8       # Total HTTP + WS packets processed
red_score:        .skip 8
blue_score:       .skip 8
ts_buf:           .skip 16      # struct timespec { tv_sec, tv_nsec }
current_map:      .skip 32

# epoll_event on x86_64 Linux is packed 12 bytes: { uint32 events; uint64 data; }
.align 8
ep_ev_tmp:        .skip 16
ep_events:        .skip (64 * 12)

# Fast O(1) fd -> player slot map (0xFF = none)
.align 16
fd_to_slot:       .skip MAX_FD_MAP

.align 16
players:          .skip (MAX_PLAYERS * PLAYER_SIZE)

# SHA-1 & Base64 scratch buffers
.align 16
sha1_in:          .skip 128
sha1_pad:         .skip 128
sha1_w:           .skip 320     # 80 * 4 bytes
sha1_h:           .skip 20      # 5 * 4 bytes (H0..H4)
sha1_digest:      .skip 20
b64_out:          .skip 32

# Network & static file buffers
.align 16
req_buf:          .skip 8192
ws_rx_buf:        .skip 4096
hdr_buf:          .skip 512
resp_buf:         .skip 16384
ws_tx_buf:        .skip 16400
file_buf:         .skip 131072  # 128 KB static file buffer

.section .text
.global _start

_start:
    # Ignore SIGPIPE
    mov rax, SYS_RT_SIGACTION
    mov rdi, SIGPIPE
    lea rsi, [rip + sig_ign_act]
    xor rdx, rdx
    mov r10, 8
    syscall

    # Initialize fd_to_slot to 0xFF
    lea rdi, [rip + fd_to_slot]
    mov rcx, MAX_FD_MAP
    mov al, 0xFF
    rep stosb

    # Initialize default map = "bunker"
    lea rdi, [rip + current_map]
    lea rsi, [rip + str_default_map]
    mov rdx, 31
    call copy_cstr_limit

    # Record start time & initial tick
    call get_now_sec
    mov [rip + start_time], rax
    call get_now_ms
    mov [rip + last_tick_ms], rax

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

    # Create epoll instance
    mov rax, SYS_EPOLL_CREATE1
    xor rdi, rdi
    syscall
    test rax, rax
    js fatal_sock
    mov [rip + ep_fd], rax

    # Register server_fd with epoll
    mov dword ptr [rip + ep_ev_tmp], EPOLLIN
    mov rax, [rip + server_fd]
    mov qword ptr [rip + ep_ev_tmp + 4], rax
    mov rax, SYS_EPOLL_CTL
    mov rdi, [rip + ep_fd]
    mov rsi, EPOLL_CTL_ADD
    mov rdx, [rip + server_fd]
    lea r10, [rip + ep_ev_tmp]
    syscall

    # Print startup banner
    mov rax, SYS_WRITE
    mov rdi, 1
    lea rsi, [rip + banner]
    mov rdx, banner_len
    syscall

# ==============================================================================
# MAIN EPOLL EVENT LOOP (20 Hz Game Broadcast Tick)
# ==============================================================================
epoll_loop:
    mov rax, SYS_EPOLL_WAIT
    mov rdi, [rip + ep_fd]
    lea rsi, [rip + ep_events]
    mov rdx, 64
    mov r10, TICK_MS            # timeout = 50 ms
    syscall
    test rax, rax
    js epoll_check_tick

    mov r12, rax                # r12 = number of ready events
    xor r13, r13                # r13 = event index

.ev_loop:
    cmp r13, r12
    jge epoll_check_tick

    # Each epoll_event is 12 bytes: [events:4][fd:8]
    mov rax, r13
    imul rax, rax, 12
    lea rbx, [rip + ep_events]
    add rbx, rax
    mov r14d, dword ptr [rbx]       # r14d = events mask
    mov r15, qword ptr [rbx + 4]    # r15  = fd

    cmp r15, [rip + server_fd]
    je .ev_accept

    # Existing WebSocket client event
    test r14d, (EPOLLERR | EPOLLHUP | EPOLLRDHUP)
    jnz .ev_ws_drop

    mov rdi, r15
    call handle_ws_read
    jmp .ev_next

.ev_ws_drop:
    mov rdi, r15
    call close_ws_client
    jmp .ev_next

.ev_accept:
    call handle_new_connection

.ev_next:
    inc r13
    jmp .ev_loop

epoll_check_tick:
    call get_now_ms
    mov rbx, rax
    sub rax, [rip + last_tick_ms]
    cmp rax, TICK_MS
    jl epoll_loop
    mov [rip + last_tick_ms], rbx
    call broadcast_game_state
    jmp epoll_loop

# ==============================================================================
# HANDLE NEW INCOMING TCP CONNECTION (HTTP or WebSocket Upgrade)
# ==============================================================================
handle_new_connection:
    push r12
    push r13
    mov rax, SYS_ACCEPT
    mov rdi, [rip + server_fd]
    xor rsi, rsi
    xor rdx, rdx
    syscall
    test rax, rax
    js .hnc_done
    mov [rip + client_fd], rax

    # Set 1s receive timeout on initial HTTP read
    mov rax, SYS_SETSOCKOPT
    mov rdi, [rip + client_fd]
    mov rsi, SOL_SOCKET
    mov rdx, SO_RCVTIMEO
    lea r10, [rip + rcv_timeo]
    mov r8, 16
    syscall

    inc qword ptr [rip + msg_count]

    mov rax, SYS_READ
    mov rdi, [rip + client_fd]
    lea rsi, [rip + req_buf]
    mov rdx, 8190
    syscall
    test rax, rax
    jle .hnc_close

    lea rbx, [rip + req_buf]
    mov byte ptr [rbx + rax], 0

    # Check WebSocket upgrade route first: GET /ws
    lea rdi, [rip + req_buf]
    lea rsi, [rip + route_ws]
    call starts_with
    test rax, rax
    jnz .hnc_ws_upgrade

    # Check OPTIONS
    lea rdi, [rip + req_buf]
    lea rsi, [rip + route_options]
    call starts_with
    test rax, rax
    jnz .hnc_options

    # Static routes
    lea rdi, [rip + req_buf]
    lea rsi, [rip + route_root]
    call starts_with
    test rax, rax
    jnz .hnc_index

    lea rdi, [rip + req_buf]
    lea rsi, [rip + route_index]
    call starts_with
    test rax, rax
    jnz .hnc_index

    lea rdi, [rip + req_buf]
    lea rsi, [rip + route_css]
    call starts_with
    test rax, rax
    jnz .hnc_css

    lea rdi, [rip + req_buf]
    lea rsi, [rip + route_maps]
    call starts_with
    test rax, rax
    jnz .hnc_maps

    lea rdi, [rip + req_buf]
    lea rsi, [rip + route_game]
    call starts_with
    test rax, rax
    jnz .hnc_game

    lea rdi, [rip + req_buf]
    lea rsi, [rip + route_api_stats]
    call starts_with
    test rax, rax
    jnz .hnc_stats

    lea rdi, [rip + req_buf]
    lea rsi, [rip + route_api_reset]
    call starts_with
    test rax, rax
    jnz .hnc_reset

    # 404 Not Found
    mov rdi, [rip + client_fd]
    lea rsi, [rip + http_404]
    mov rdx, http_404_len
    call write_all
    jmp .hnc_close

.hnc_options:
    mov rdi, [rip + client_fd]
    lea rsi, [rip + http_204]
    mov rdx, http_204_len
    call write_all
    jmp .hnc_close

.hnc_index:
    lea rdi, [rip + path_index]
    lea rsi, [rip + ct_html]
    call send_static_file
    jmp .hnc_close

.hnc_css:
    lea rdi, [rip + path_css]
    lea rsi, [rip + ct_css]
    call send_static_file
    jmp .hnc_close

.hnc_maps:
    lea rdi, [rip + path_maps]
    lea rsi, [rip + ct_js]
    call send_static_file
    jmp .hnc_close

.hnc_game:
    lea rdi, [rip + path_game]
    lea rsi, [rip + ct_js]
    call send_static_file
    jmp .hnc_close

.hnc_stats:
    call handle_api_stats
    jmp .hnc_close

.hnc_reset:
    mov qword ptr [rip + red_score], 0
    mov qword ptr [rip + blue_score], 0
    lea rdi, [rip + ct_text]
    lea rsi, [rip + str_ok]
    mov rdx, 4
    call send_text_response
    jmp .hnc_close

.hnc_ws_upgrade:
    call handle_ws_upgrade
    # Do NOT close client_fd if upgrade succeeded (rax == 1)
    test rax, rax
    jnz .hnc_done

.hnc_close:
    mov rax, SYS_CLOSE
    mov rdi, [rip + client_fd]
    syscall
.hnc_done:
    pop r13
    pop r12
    ret

# ==============================================================================
# GET /api/stats -> msg_count|uptime|active_players|red_score|blue_score|map
# ==============================================================================
handle_api_stats:
    push r13
    call count_active_players
    mov r13, rax

    lea rdi, [rip + resp_buf]
    mov rax, [rip + msg_count]
    call append_u64
    mov byte ptr [rdi], '|'
    inc rdi

    call get_now_sec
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
    sub rdi, rsi
    mov rdx, rdi
    lea rdi, [rip + ct_text]
    call send_text_response
    pop r13
    ret

# ==============================================================================
# WEBSOCKET RFC 6455 HANDSHAKE UPGRADE (returns rax = 1 if upgraded, 0 if fail)
# ==============================================================================
handle_ws_upgrade:
    push rbx
    push r12
    push r13
    push r14

    # Check client_fd < MAX_FD_MAP
    mov rax, [rip + client_fd]
    cmp rax, MAX_FD_MAP
    jae .wsu_fail

    # Find Sec-WebSocket-Key header (case-insensitive)
    lea rdi, [rip + req_buf]
    lea rsi, [rip + ws_key_hdr]
    call find_header_ci
    test rax, rax
    jz .wsu_fail

    # Skip leading spaces after ':'
.wsu_skip_sp:
    cmp byte ptr [rax], ' '
    jne .wsu_copy_key
    inc rax
    jmp .wsu_skip_sp

.wsu_copy_key:
    # Copy key into sha1_in until \r or \n or space (max 48 bytes)
    lea rdi, [rip + sha1_in]
    mov rsi, rax
    xor rcx, rcx
.wsu_kloop:
    mov al, byte ptr [rsi]
    cmp al, 33
    jb .wsu_kdone
    cmp rcx, 48
    jge .wsu_kdone
    mov byte ptr [rdi], al
    inc rdi
    inc rsi
    inc rcx
    jmp .wsu_kloop
.wsu_kdone:
    test rcx, rcx
    jz .wsu_fail

    # Append RFC 6455 GUID
    lea rsi, [rip + ws_guid]
    call append_cstr
    lea rsi, [rip + sha1_in]
    sub rdi, rsi                # rdi = total length for SHA-1

    # Compute SHA-1(sha1_in, len) -> sha1_digest (20 bytes)
    mov rsi, rdi
    lea rdi, [rip + sha1_in]
    call sha1_compute

    # Base64-encode 20-byte sha1_digest -> b64_out (28 chars + NUL)
    lea rdi, [rip + sha1_digest]
    lea rsi, [rip + b64_out]
    call base64_encode_20

    # Find free player slot
    xor r12, r12
    lea rbx, [rip + players]
.wsu_find_slot:
    cmp r12, MAX_PLAYERS
    jge .wsu_fail
    cmp qword ptr [rbx + P_ACTIVE], 0
    je .wsu_slot_ok
    add rbx, PLAYER_SIZE
    inc r12
    jmp .wsu_find_slot

.wsu_slot_ok:
    # Send HTTP 101 Switching Protocols response
    lea rdi, [rip + hdr_buf]
    lea rsi, [rip + http_101_pre]
    call append_cstr
    lea rsi, [rip + b64_out]
    call append_cstr
    lea rsi, [rip + http_101_end]
    call append_cstr

    lea rsi, [rip + hdr_buf]
    sub rdi, rsi
    mov rdx, rdi
    mov rdi, [rip + client_fd]
    call write_all

    # Initialize player slot (r12 = slot, rbx = player ptr)
    mov qword ptr [rbx + P_ACTIVE], 1
    mov rax, [rip + client_fd]
    mov [rbx + P_FD], rax
    mov qword ptr [rbx + P_TEAM], 0
    mov qword ptr [rbx + P_HP], 100
    mov qword ptr [rbx + P_KILLS], 0
    mov qword ptr [rbx + P_DEATHS], 0

    lea rdi, [rbx + P_POS]
    lea rsi, [rip + str_default_pos]
    mov rdx, 63
    call copy_cstr_limit

    lea rdi, [rbx + P_NAME]
    lea rsi, [rip + str_default_name]
    mov rdx, 15
    call copy_cstr_limit

    # Record fd -> slot
    mov rax, [rip + client_fd]
    lea rcx, [rip + fd_to_slot]
    mov byte ptr [rcx + rax], r12b

    # Add client_fd to epoll
    mov dword ptr [rip + ep_ev_tmp], (EPOLLIN | EPOLLRDHUP)
    mov rax, [rip + client_fd]
    mov qword ptr [rip + ep_ev_tmp + 4], rax
    mov rax, SYS_EPOLL_CTL
    mov rdi, [rip + ep_fd]
    mov rsi, EPOLL_CTL_ADD
    mov rdx, [rip + client_fd]
    lea r10, [rip + ep_ev_tmp]
    syscall

    # Send welcome WS frame: "ID|<slot>|<current_map>"
    lea rdi, [rip + resp_buf]
    lea rsi, [rip + str_id_pre]
    call append_cstr
    mov rax, r12
    call append_u64
    mov byte ptr [rdi], '|'
    inc rdi
    lea rsi, [rip + current_map]
    call append_cstr

    lea rsi, [rip + resp_buf]
    sub rdi, rsi
    mov rdx, rdi
    mov rdi, [rip + client_fd]
    call ws_send_text_fd

    mov rax, 1
    jmp .wsu_ret

.wsu_fail:
    xor rax, rax
.wsu_ret:
    pop r14
    pop r13
    pop r12
    pop rbx
    ret

# ==============================================================================
# HANDLE INCOMING WEBSOCKET FRAME FROM CONNECTED CLIENT (rdi = fd)
# ==============================================================================
handle_ws_read:
    push rbx
    push r12
    push r13
    push r14
    push r15
    mov r12, rdi                # r12 = fd

    # Look up player slot
    cmp r12, MAX_FD_MAP
    jae .wsr_drop
    lea rbx, [rip + fd_to_slot]
    movzx r13, byte ptr [rbx + r12]
    cmp r13, MAX_PLAYERS
    jae .wsr_drop

    # Read frame bytes
    mov rax, SYS_READ
    mov rdi, r12
    lea rsi, [rip + ws_rx_buf]
    mov rdx, 4094
    syscall
    test rax, rax
    jle .wsr_drop
    mov r14, rax                # r14 = bytes read

    inc qword ptr [rip + msg_count]

    # Parse single/coalesced frames in ws_rx_buf
    xor r15, r15                # r15 = offset in ws_rx_buf
.wsr_frame_loop:
    mov rax, r14
    sub rax, r15
    cmp rax, 2
    jl .wsr_done

    lea rbx, [rip + ws_rx_buf]
    add rbx, r15

    movzx eax, byte ptr [rbx]
    and al, 0x0F                # al = opcode
    cmp al, 0x08                # Close frame
    je .wsr_drop
    cmp al, 0x09                # Ping frame
    je .wsr_pong

    # Extract payload length & mask
    movzx rcx, byte ptr [rbx + 1]
    mov r8, rcx
    and r8, 0x80                # r8 = masked bit
    and rcx, 0x7F               # rcx = len7
    mov r9, 2                   # r9 = header size so far

    cmp rcx, 126
    jl .wsr_len_ok
    ja .wsr_done                # Ignore giant >64KB frames
    # 16-bit extended length
    mov rax, r14
    sub rax, r15
    cmp rax, 4
    jl .wsr_done
    movzx rcx, byte ptr [rbx + 2]
    shl rcx, 8
    movzx edx, byte ptr [rbx + 3]
    or rcx, rdx
    mov r9, 4

.wsr_len_ok:
    # Total frame size = r9 + (4 if masked else 0) + rcx
    mov r10, r9
    test r8, r8
    jz .wsr_no_mask_sz
    add r10, 4
.wsr_no_mask_sz:
    mov r11, r10
    add r11, rcx                # r11 = total frame bytes
    mov rax, r14
    sub rax, r15
    cmp rax, r11
    jl .wsr_done                # Incomplete frame

    # Unmask payload in-place if masked
    lea rsi, [rbx + r10]        # rsi = payload ptr
    test r8, r8
    jz .wsr_unmasked
    lea rdi, [rbx + r9]         # rdi = 4-byte mask key
    xor rdx, rdx
.wsr_unmask_loop:
    cmp rdx, rcx
    jge .wsr_unmasked
    mov r8, rdx
    and r8, 3
    mov al, byte ptr [rdi + r8]
    xor byte ptr [rsi + rdx], al
    inc rdx
    jmp .wsr_unmask_loop

.wsr_unmasked:
    # Null-terminate payload safely (save byte after payload)
    push r11
    movzx eax, byte ptr [rsi + rcx]
    push rax
    mov byte ptr [rsi + rcx], 0

    # Process message (rdi = slot r13, rsi = payload ptr)
    mov rdi, r13
    call process_ws_message

    # Restore saved byte & advance to next coalesced frame
    pop rax
    pop r11
    # Recompute rsi just in case
    add r15, r11
    jmp .wsr_frame_loop

.wsr_pong:
    mov rdi, r12
    lea rsi, [rip + ws_pong_frame]
    mov rdx, 2
    call write_all
    jmp .wsr_done

.wsr_drop:
    mov rdi, r12
    call close_ws_client

.wsr_done:
    pop r15
    pop r14
    pop r13
    pop r12
    pop rbx
    ret

# ==============================================================================
# PROCESS DECODED WEBSOCKET GAME MESSAGE (rdi = slot, rsi = payload cstr)
# Messages:
#   J|team|name               -> Join/update player info
#   S|x,y,z,yaw,pitch,alive   -> Position sync
#   H|victim_id|damage        -> Authoritative hit/kill
#   M|map_id                  -> Switch active map
# ==============================================================================
process_ws_message:
    push rbx
    push r12
    push r13
    push r14
    push r15

    mov r12, rdi                # r12 = slot
    mov r13, rsi                # r13 = payload

    # Player struct pointer: rbx = players + slot * 128
    mov rbx, r12
    shl rbx, 7
    lea rax, [rip + players]
    add rbx, rax

    mov al, byte ptr [r13]
    cmp byte ptr [r13 + 1], '|'
    jne .pwm_done

    cmp al, 'S'
    je .pwm_sync
    cmp al, 'J'
    je .pwm_join
    cmp al, 'H'
    je .pwm_hit
    cmp al, 'M'
    je .pwm_map
    jmp .pwm_done

.pwm_sync:
    lea rdi, [rbx + P_POS]
    lea rsi, [r13 + 2]
    mov rdx, 63
    call copy_safe_token
    jmp .pwm_done

.pwm_join:
    lea rdi, [r13 + 2]
    call parse_u64
    and rax, 1
    mov [rbx + P_TEAM], rax
    mov qword ptr [rbx + P_HP], 100
    cmp byte ptr [rdi], '|'
    jne .pwm_done
    inc rdi
    mov rsi, rdi
    lea rdi, [rbx + P_NAME]
    mov rdx, 15
    call copy_safe_token
    cmp byte ptr [rbx + P_NAME], 0
    jne .pwm_done
    lea rdi, [rbx + P_NAME]
    lea rsi, [rip + str_default_name]
    mov rdx, 15
    call copy_cstr_limit
    jmp .pwm_done

.pwm_map:
    lea rdi, [rip + current_map]
    lea rsi, [r13 + 2]
    mov rdx, 30
    call copy_safe_token
    cmp byte ptr [rip + current_map], 0
    jne .pwm_done
    lea rdi, [rip + current_map]
    lea rsi, [rip + str_default_map]
    mov rdx, 30
    call copy_cstr_limit
    jmp .pwm_done

.pwm_hit:
    # H|victim_id|damage
    lea rdi, [r13 + 2]
    call parse_u64
    mov r14, rax                # r14 = victim_id
    cmp byte ptr [rdi], '|'
    jne .pwm_done
    inc rdi
    call parse_u64
    mov r15, rax                # r15 = damage

    cmp r14, MAX_PLAYERS
    jae .pwm_done
    cmp r15, 100
    jbe .pwm_dmg_ok
    mov r15, 100
.pwm_dmg_ok:

    # Victim ptr in rcx
    mov rcx, r14
    shl rcx, 7
    lea rax, [rip + players]
    add rcx, rax
    cmp qword ptr [rcx + P_ACTIVE], 1
    jne .pwm_done

    mov rax, [rcx + P_HP]
    cmp rax, r15
    ja .pwm_survive

    # Victim killed!
    mov qword ptr [rcx + P_HP], 100
    inc qword ptr [rcx + P_DEATHS]
    inc qword ptr [rbx + P_KILLS]

    cmp qword ptr [rbx + P_TEAM], 0
    jne .pwm_blue_pt
    inc qword ptr [rip + red_score]
    jmp .pwm_bcast_kill
.pwm_blue_pt:
    inc qword ptr [rip + blue_score]

.pwm_bcast_kill:
    # Broadcast "K|killerName|killerTeam|victimName|victimTeam"
    lea rdi, [rip + resp_buf]
    lea rsi, [rip + str_k]
    call append_cstr
    lea rsi, [rbx + P_NAME]
    call append_cstr
    mov byte ptr [rdi], '|'
    inc rdi
    mov rax, [rbx + P_TEAM]
    call append_u64
    mov byte ptr [rdi], '|'
    inc rdi
    lea rsi, [rcx + P_NAME]
    call append_cstr
    mov byte ptr [rdi], '|'
    inc rdi
    mov rax, [rcx + P_TEAM]
    call append_u64

    lea rsi, [rip + resp_buf]
    sub rdi, rsi
    mov rdx, rdi
    call ws_broadcast_text
    jmp .pwm_done

.pwm_survive:
    sub rax, r15
    mov [rcx + P_HP], rax

.pwm_done:
    pop r15
    pop r14
    pop r13
    pop r12
    pop rbx
    ret

# ==============================================================================
# CLOSE & CLEAN UP WEBSOCKET CLIENT (rdi = fd)
# ==============================================================================
close_ws_client:
    push rbx
    push r12
    mov r12, rdi

    # Remove from epoll
    mov rax, SYS_EPOLL_CTL
    mov rdi, [rip + ep_fd]
    mov rsi, EPOLL_CTL_DEL
    mov rdx, r12
    xor r10, r10
    syscall

    # Clear player slot if mapped
    cmp r12, MAX_FD_MAP
    jae .cwc_close
    lea rbx, [rip + fd_to_slot]
    movzx rax, byte ptr [rbx + r12]
    mov byte ptr [rbx + r12], 0xFF
    cmp rax, MAX_PLAYERS
    jae .cwc_close
    shl rax, 7
    lea rbx, [rip + players]
    add rbx, rax
    mov qword ptr [rbx + P_ACTIVE], 0
    mov qword ptr [rbx + P_FD], -1

.cwc_close:
    mov rax, SYS_CLOSE
    mov rdi, r12
    syscall

    pop r12
    pop rbx
    ret

# ==============================================================================
# 20 HZ GAME STATE BROADCAST TO ALL CONNECTED WEBSOCKET PLAYERS
# ==============================================================================
broadcast_game_state:
    push rbx
    push rcx

    # Skip if 0 active players
    call count_active_players
    test rax, rax
    jz .bgs_done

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

    mov rax, [rip + msg_count]
    call append_u64
    mov byte ptr [rdi], '|'
    inc rdi

    call get_now_sec
    sub rax, [rip + start_time]
    call append_u64
    mov byte ptr [rdi], '|'
    inc rdi

    lea rsi, [rip + current_map]
    call append_cstr
    mov byte ptr [rdi], '\n'
    inc rdi

    # Append all active players
    xor rcx, rcx
    lea rbx, [rip + players]
.bgs_loop:
    cmp rcx, MAX_PLAYERS
    jge .bgs_send
    cmp qword ptr [rbx + P_ACTIVE], 1
    jne .bgs_next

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

.bgs_next:
    add rbx, PLAYER_SIZE
    inc rcx
    jmp .bgs_loop

.bgs_send:
    lea rsi, [rip + resp_buf]
    sub rdi, rsi
    mov rdx, rdi
    call ws_broadcast_text

.bgs_done:
    pop rcx
    pop rbx
    ret

# ==============================================================================
# WEBSOCKET FRAME BUILDER & SENDER
# ==============================================================================

# ws_build_frame(rsi=payload, rdx=len) -> rax=total_frame_len in ws_tx_buf
ws_build_frame:
    push rcx
    push rdi
    push rsi

    lea rdi, [rip + ws_tx_buf]
    mov byte ptr [rdi], 0x81    # FIN=1, opcode=1 (Text)
    cmp rdx, 126
    jae .wbf_ext16

    mov byte ptr [rdi + 1], dl
    add rdi, 2
    mov rax, rdx
    add rax, 2
    jmp .wbf_copy

.wbf_ext16:
    mov byte ptr [rdi + 1], 126
    mov rcx, rdx
    shr rcx, 8
    mov byte ptr [rdi + 2], cl
    mov byte ptr [rdi + 3], dl
    add rdi, 4
    mov rax, rdx
    add rax, 4

.wbf_copy:
    mov rcx, rdx
    rep movsb

    pop rsi
    pop rdi
    pop rcx
    ret

# ws_send_text_fd(rdi=fd, rsi=payload, rdx=len)
ws_send_text_fd:
    push r12
    mov r12, rdi
    call ws_build_frame         # rax = frame len
    mov rdi, r12
    lea rsi, [rip + ws_tx_buf]
    mov rdx, rax
    call write_all
    pop r12
    ret

# ws_broadcast_text(rsi=payload, rdx=len) -> builds frame ONCE, sends to all WS clients
ws_broadcast_text:
    push rbx
    push rcx
    push r12

    call ws_build_frame
    mov r12, rax                # r12 = frame len

    xor rcx, rcx
    lea rbx, [rip + players]
.wbt_loop:
    cmp rcx, MAX_PLAYERS
    jge .wbt_done
    cmp qword ptr [rbx + P_ACTIVE], 1
    jne .wbt_next

    push rcx
    mov rdi, [rbx + P_FD]
    lea rsi, [rip + ws_tx_buf]
    mov rdx, r12
    call write_all
    pop rcx

.wbt_next:
    add rbx, PLAYER_SIZE
    inc rcx
    jmp .wbt_loop

.wbt_done:
    pop r12
    pop rcx
    pop rbx
    ret

# ==============================================================================
# PURE x86_64 ASSEMBLY SHA-1 (RFC 3174) — supports up to 119-byte inputs
# sha1_compute(rdi=data, rsi=len) -> writes 20-byte digest to sha1_digest
# ==============================================================================
sha1_compute:
    push rbx
    push rbp
    push r12
    push r13
    push r14
    push r15

    mov r12, rdi                # input ptr
    mov r13, rsi                # input len

    # Zero sha1_pad (128 bytes)
    lea rdi, [rip + sha1_pad]
    xor eax, eax
    mov rcx, 16
    rep stosq

    # Copy input into sha1_pad
    lea rdi, [rip + sha1_pad]
    mov rsi, r12
    mov rcx, r13
    rep movsb

    # Append 0x80
    lea rdi, [rip + sha1_pad]
    mov byte ptr [rdi + r13], 0x80

    # Determine 1 or 2 blocks and store bit length (big-endian 64-bit)
    mov rax, r13
    shl rax, 3                  # bit length
    bswap rax
    cmp r13, 56
    jae .sha_two_blocks
    mov qword ptr [rdi + 56], rax
    mov r14, 1                  # r14 = num_blocks
    jmp .sha_init_h
.sha_two_blocks:
    mov qword ptr [rdi + 120], rax
    mov r14, 2

.sha_init_h:
    lea rbx, [rip + sha1_h]
    mov dword ptr [rbx + 0],  0x67452301
    mov dword ptr [rbx + 4],  0xEFCDAB89
    mov dword ptr [rbx + 8],  0x98BADCFE
    mov dword ptr [rbx + 12], 0x10325476
    mov dword ptr [rbx + 16], 0xC3D2E1F0

    xor r15, r15                # r15 = block index (0..r14-1)
.sha_block_loop:
    cmp r15, r14
    jge .sha_finish

    # Block ptr in rsi
    mov rax, r15
    shl rax, 6                  # * 64
    lea rsi, [rip + sha1_pad]
    add rsi, rax

    # Load 16 big-endian 32-bit words into sha1_w[0..15]
    lea rdi, [rip + sha1_w]
    xor rcx, rcx
.sha_load_w:
    mov eax, dword ptr [rsi + rcx * 4]
    bswap eax
    mov dword ptr [rdi + rcx * 4], eax
    inc rcx
    cmp rcx, 16
    jl .sha_load_w

    # Expand sha1_w[16..79]
.sha_expand_w:
    mov eax, dword ptr [rdi + rcx * 4 - 12]   # W[i-3]
    xor eax, dword ptr [rdi + rcx * 4 - 32]   # W[i-8]
    xor eax, dword ptr [rdi + rcx * 4 - 56]   # W[i-14]
    xor eax, dword ptr [rdi + rcx * 4 - 64]   # W[i-16]
    rol eax, 1
    mov dword ptr [rdi + rcx * 4], eax
    inc rcx
    cmp rcx, 80
    jl .sha_expand_w

    # Working vars: r8d=a, r9d=b, r10d=c, r11d=d, ebp=e
    lea rbx, [rip + sha1_h]
    mov r8d,  dword ptr [rbx + 0]
    mov r9d,  dword ptr [rbx + 4]
    mov r10d, dword ptr [rbx + 8]
    mov r11d, dword ptr [rbx + 12]
    mov ebp,  dword ptr [rbx + 16]

    xor rcx, rcx                # t = 0..79
.sha_round:
    cmp rcx, 20
    jl .sha_r0
    cmp rcx, 40
    jl .sha_r1
    cmp rcx, 60
    jl .sha_r2

    # 60..79: f = b ^ c ^ d, k = 0xCA62C1D6
    mov eax, r9d
    xor eax, r10d
    xor eax, r11d
    mov edx, 0xCA62C1D6
    jmp .sha_step

.sha_r0:
    # 0..19: f = (b & c) | ((~b) & d), k = 0x5A827999
    mov eax, r9d
    and eax, r10d
    mov edx, r9d
    not edx
    and edx, r11d
    or eax, edx
    mov edx, 0x5A827999
    jmp .sha_step

.sha_r1:
    # 20..39: f = b ^ c ^ d, k = 0x6ED9EBA1
    mov eax, r9d
    xor eax, r10d
    xor eax, r11d
    mov edx, 0x6ED9EBA1
    jmp .sha_step

.sha_r2:
    # 40..59: f = (b & c) | (b & d) | (c & d), k = 0x8F1BBCDC
    mov eax, r9d
    and eax, r10d
    mov edx, r9d
    and edx, r11d
    or eax, edx
    mov edx, r10d
    and edx, r11d
    or eax, edx
    mov edx, 0x8F1BBCDC

.sha_step:
    # temp (eax) = rol32(a, 5) + f + e + k + W[t]
    add eax, ebp
    add eax, edx
    add eax, dword ptr [rdi + rcx * 4]
    mov edx, r8d
    rol edx, 5
    add eax, edx

    mov ebp, r11d               # e = d
    mov r11d, r10d              # d = c
    mov r10d, r9d
    rol r10d, 30                # c = rol32(b, 30)
    mov r9d, r8d                # b = a
    mov r8d, eax                # a = temp

    inc rcx
    cmp rcx, 80
    jl .sha_round

    # Add working vars back to H0..H4
    add dword ptr [rbx + 0],  r8d
    add dword ptr [rbx + 4],  r9d
    add dword ptr [rbx + 8],  r10d
    add dword ptr [rbx + 12], r11d
    add dword ptr [rbx + 16], ebp

    inc r15
    jmp .sha_block_loop

.sha_finish:
    # Output big-endian 20-byte digest
    lea rsi, [rip + sha1_h]
    lea rdi, [rip + sha1_digest]
    xor rcx, rcx
.sha_out_loop:
    mov eax, dword ptr [rsi + rcx * 4]
    bswap eax
    mov dword ptr [rdi + rcx * 4], eax
    inc rcx
    cmp rcx, 5
    jl .sha_out_loop

    pop r15
    pop r14
    pop r13
    pop r12
    pop rbp
    pop rbx
    ret

# ==============================================================================
# BASE64 ENCODER FOR 20-BYTE SHA-1 DIGEST -> 28 ASCII CHARS + NUL
# base64_encode_20(rdi=src20, rsi=dst29)
# ==============================================================================
base64_encode_20:
    push rbx
    push rcx
    push rdx
    lea rbx, [rip + b64_table]
    xor rcx, rcx                # 6 full 3-byte groups = 18 bytes
.b64_loop:
    cmp rcx, 18
    jge .b64_tail

    movzx eax, byte ptr [rdi + rcx]
    shl eax, 16
    movzx edx, byte ptr [rdi + rcx + 1]
    shl edx, 8
    or eax, edx
    movzx edx, byte ptr [rdi + rcx + 2]
    or eax, edx

    mov edx, eax
    shr edx, 18
    and edx, 0x3F
    mov dl, byte ptr [rbx + rdx]
    mov byte ptr [rsi], dl

    mov edx, eax
    shr edx, 12
    and edx, 0x3F
    mov dl, byte ptr [rbx + rdx]
    mov byte ptr [rsi + 1], dl

    mov edx, eax
    shr edx, 6
    and edx, 0x3F
    mov dl, byte ptr [rbx + rdx]
    mov byte ptr [rsi + 2], dl

    mov edx, eax
    and edx, 0x3F
    mov dl, byte ptr [rbx + rdx]
    mov byte ptr [rsi + 3], dl

    add rcx, 3
    add rsi, 4
    jmp .b64_loop

.b64_tail:
    # Last 2 bytes (index 18, 19) -> 3 base64 chars + '='
    movzx eax, byte ptr [rdi + 18]
    shl eax, 16
    movzx edx, byte ptr [rdi + 19]
    shl edx, 8
    or eax, edx

    mov edx, eax
    shr edx, 18
    and edx, 0x3F
    mov dl, byte ptr [rbx + rdx]
    mov byte ptr [rsi], dl

    mov edx, eax
    shr edx, 12
    and edx, 0x3F
    mov dl, byte ptr [rbx + rdx]
    mov byte ptr [rsi + 1], dl

    mov edx, eax
    shr edx, 6
    and edx, 0x3F
    mov dl, byte ptr [rbx + rdx]
    mov byte ptr [rsi + 2], dl

    mov byte ptr [rsi + 3], '='
    mov byte ptr [rsi + 4], 0

    pop rdx
    pop rcx
    pop rbx
    ret

# ==============================================================================
# UTILITY & HTTP HELPERS
# ==============================================================================

# find_header_ci(rdi=haystack, rsi=lower_needle) -> rax=ptr after match or 0
find_header_ci:
    push rbx
    push rcx
.fh_outer:
    cmp byte ptr [rdi], 0
    je .fh_none
    mov rbx, rdi
    mov rcx, rsi
.fh_inner:
    mov al, byte ptr [rcx]
    test al, al
    jz .fh_found
    mov dl, byte ptr [rbx]
    test dl, dl
    jz .fh_none
    # Lowercase dl if 'A'..'Z'
    cmp dl, 'A'
    jb .fh_cmp
    cmp dl, 'Z'
    ja .fh_cmp
    add dl, 32
.fh_cmp:
    cmp dl, al
    jne .fh_next
    inc rbx
    inc rcx
    jmp .fh_inner
.fh_next:
    inc rdi
    jmp .fh_outer
.fh_found:
    mov rax, rbx
    pop rcx
    pop rbx
    ret
.fh_none:
    xor rax, rax
    pop rcx
    pop rbx
    ret

# get_now_sec() -> rax = monotonic seconds (preserves rcx, r11, rdi, rsi)
get_now_sec:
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

# get_now_ms() -> rax = monotonic milliseconds (preserves rcx, r11, rdi, rsi, rdx)
get_now_ms:
    push rcx
    push r11
    push rdi
    push rsi
    push rdx
    mov rax, SYS_CLOCK_GETTIME
    mov rdi, CLOCK_MONOTONIC
    lea rsi, [rip + ts_buf]
    syscall
    mov rax, [rip + ts_buf]
    imul rax, rax, 1000
    mov rdx, [rip + ts_buf + 8]
    push rax
    mov rax, rdx
    xor rdx, rdx
    mov rcx, 1000000
    div rcx
    pop rdx
    add rax, rdx
    pop rdx
    pop rsi
    pop rdi
    pop r11
    pop rcx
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
    mov r13, rsi

    mov rax, SYS_OPEN
    mov rsi, O_RDONLY
    xor rdx, rdx
    syscall
    test rax, rax
    js .ssf_404
    mov r12, rax

    xor r14, r14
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

    mov rdi, r13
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
    mov r12, rdi
    mov r13, rsi
    mov r14, rdx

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

    lea rsi, [rip + hdr_buf]
    sub rdi, rsi
    mov rdx, rdi
    mov rdi, [rip + client_fd]
    call write_all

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

# starts_with(rdi=haystack, rsi=prefix) -> rax=1 or 0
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

# parse_u64(rdi=str) -> rax=value, rdi=advanced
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

# append_u64(rdi=dst, rax=val) -> rdi=advanced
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

# append_cstr(rdi=dst, rsi=src) -> rdi=advanced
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

fatal_sock:
    mov rax, SYS_WRITE
    mov rdi, 2
    lea rsi, [rip + err_sock_msg]
    mov rdx, err_sock_len
    syscall
    mov rax, SYS_EXIT
    mov rdi, 1
    syscall
