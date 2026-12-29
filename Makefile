ALIEN ?= $(shell command -v alien 2>/dev/null || echo $(HOME)/.cache/alien-src/build/alien)
ALIEN_FMT ?= $(shell command -v alien-fmt 2>/dev/null || echo $(HOME)/.cache/alien-src/build/alien-fmt)
CC ?= clang
CFLAGS_STRICT = -std=c99 -Wall -Wextra -Werror -pedantic -Iinclude
CFLAGS_ASAN = $(CFLAGS_STRICT) -O1 -g -fsanitize=address,undefined -fno-omit-frame-pointer

UNAME_S := $(shell uname -s)
ifeq ($(UNAME_S),Darwin)
  SHLIB := build/libpit.dylib
  SHLIB_FLAGS := -dynamiclib -Wl,-install_name,@rpath/libpit.dylib
else
  SHLIB := build/libpit.so
  SHLIB_FLAGS := -shared -Wl,-soname,libpit.so
endif

.PHONY: all check fmt test repro clean

all: build/alien-pit build/libpit.a $(SHLIB) build/alien-pit.wasm build/test_cabi build/test_cabi_asan

build:
	mkdir -p build

fmt:
	$(ALIEN_FMT) -i lib/pit_core.aln src/pit_cli.aln src/pit_cabi.aln src/pit_wasm.aln

check:
	$(ALIEN_FMT) --check lib/pit_core.aln src/pit_cli.aln src/pit_cabi.aln src/pit_wasm.aln
	$(ALIEN) --check-only --caps none --strict-types --file lib/pit_core.aln
	$(ALIEN) --check-only --lib-dir lib --file src/pit_cli.aln
	$(ALIEN) --check-only --lib-dir lib --file src/pit_cabi.aln
	$(ALIEN) --check-only --lib-dir lib --file src/pit_wasm.aln

build/alien-pit: lib/pit_core.aln src/pit_cli.aln | build
	$(ALIEN) -O2 --lib-dir lib --file src/pit_cli.aln --link-exe build/alien-pit

build/libpit.o: lib/pit_core.aln src/pit_cabi.aln | build
	$(ALIEN) -O2 --lib --lib-prefix pit_rt_ --strict-c-abi --lib-dir lib --file src/pit_cabi.aln --out-obj build/libpit.o

build/libpit.a: build/libpit.o
	ar rcs build/libpit.a build/libpit.o

$(SHLIB): build/libpit.o
	$(CC) $(SHLIB_FLAGS) -o $@ build/libpit.o -lm

build/alien-pit.wasm: lib/pit_core.aln src/pit_wasm.aln | build
	$(ALIEN) --target wasm32-web --lib --strict-c-abi -O2 --wasm-compact --wasm-strip --lib-dir lib --file src/pit_wasm.aln --out-obj build/alien-pit.wasm

build/test_cabi: tests/test_cabi.c build/libpit.a
	$(CC) $(CFLAGS_STRICT) tests/test_cabi.c build/libpit.a -lm -o build/test_cabi

build/test_cabi_asan: tests/test_cabi.c build/libpit.a
	$(CC) $(CFLAGS_ASAN) tests/test_cabi.c build/libpit.a -lm -o build/test_cabi_asan

test: all check
	./build/alien-pit test
	./build/alien-pit test --aggressive
	./build/test_cabi
	./build/test_cabi_asan
	node tests/test_wasm.mjs

repro:
	./tools/repro.sh

clean:
	rm -rf build
