ASM = as
LD  = ld
BIN = asm-strike

all: $(BIN)

$(BIN): server.s
	$(ASM) --64 server.s -o server.o
	$(LD) -s server.o -o $(BIN)
	@rm -f server.o
	@ls -lh $(BIN)

run: $(BIN)
	./$(BIN)

clean:
	rm -f server.o $(BIN)

.PHONY: all run clean
