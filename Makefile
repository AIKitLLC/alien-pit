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

.PHONY: all check fmt test test-mcp sync-site release-bundle repro clean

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

test-mcp:
	node tests/test_mcp.mjs

test: all check
	./build/alien-pit test
	./build/alien-pit test --aggressive
	./build/test_cabi
	./build/test_cabi_asan
	node tests/test_wasm.mjs
	node tests/test_mcp.mjs

sync-site: build/alien-pit.wasm
	mkdir -p site/schema site/benchmarks
	cp build/alien-pit.wasm site/alien-pit.wasm
	cp llms.txt site/llms.txt
	cp llms-full.txt site/llms-full.txt
	cp AGENTS.md site/AGENTS.md
	cp skills/alien-pit/SKILL.md site/SKILL.md
	cp docs/schema/report-v2.schema.json site/schema/report-v2.schema.json
	cp benchmarks/redteam_hardening_vitals.json site/benchmarks/redteam_hardening_vitals.json
	cp benchmarks/mutation_matrix_24axes.json site/benchmarks/mutation_matrix_24axes.json

release-bundle: build/alien-pit.wasm
	rm -rf dist/release-v1.1.0
	mkdir -p dist/release-v1.1.0
	cp build/alien-pit.wasm dist/release-v1.1.0/alien-pit.wasm
	cp include/alien_pit.h dist/release-v1.1.0/alien_pit.h
	cp lib/pit_core.aln dist/release-v1.1.0/pit_core.aln
	cp src/pit_cli.aln dist/release-v1.1.0/pit_cli.aln
	cp mcp/server.mjs dist/release-v1.1.0/mcp-server.mjs
	cp skills/alien-pit/SKILL.md dist/release-v1.1.0/SKILL.md
	cp llms.txt dist/release-v1.1.0/llms.txt
	cp llms-full.txt dist/release-v1.1.0/llms-full.txt
	cp docs/schema/report-v2.schema.json dist/release-v1.1.0/report-v2.schema.json
	cp docs/COMPETITOR_24AXIS_REPORT.md dist/release-v1.1.0/COMPETITOR_24AXIS_REPORT.md
	cp benchmarks/mutation_matrix_24axes.json dist/release-v1.1.0/mutation_matrix_24axes.json
	(cd dist/release-v1.1.0 && \
	  if command -v sha256sum >/dev/null 2>&1; then \
	    sha256sum COMPETITOR_24AXIS_REPORT.md SKILL.md alien-pit.wasm alien_pit.h llms-full.txt llms.txt mcp-server.mjs mutation_matrix_24axes.json pit_cli.aln pit_core.aln report-v2.schema.json > SHA256SUMS.txt; \
	  else \
	    shasum -a 256 COMPETITOR_24AXIS_REPORT.md SKILL.md alien-pit.wasm alien_pit.h llms-full.txt llms.txt mcp-server.mjs mutation_matrix_24axes.json pit_cli.aln pit_core.aln report-v2.schema.json > SHA256SUMS.txt; \
	  fi)

repro:
	./tools/repro.sh

clean:
	rm -rf build dist
