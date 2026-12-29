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

ALN_FMT_FILES = lib/pit_core.aln src/pit_html.aln src/pit_cli.aln src/pit_cabi.aln src/pit_wasm.aln tests/test_core_dogfood.aln
RELEASE_DIR = dist/release-v2.0.0

.PHONY: all check fmt test test-dogfood test-rust test-mcp sync-site release-bundle repro clean

all: build/alien-pit build/libpit.a $(SHLIB) build/alien-pit.wasm build/test_cabi build/test_cabi_asan

build:
	mkdir -p build

fmt:
	$(ALIEN_FMT) -i $(ALN_FMT_FILES)

check:
	$(ALIEN_FMT) --check $(ALN_FMT_FILES)
	$(ALIEN) --check-only --caps none --strict-types --file lib/pit_core.aln
	$(ALIEN) --check-only --caps none --strict-types --lib-dir lib --file src/pit_html.aln
	$(ALIEN) --check-only --lib-dir lib --lib-dir src --file src/pit_cli.aln
	$(ALIEN) --check-only --lib-dir lib --file src/pit_cabi.aln
	$(ALIEN) --check-only --lib-dir lib --file src/pit_wasm.aln

build/alien-pit: lib/pit_core.aln src/pit_html.aln src/pit_cli.aln | build
	$(ALIEN) -O2 --lib-dir lib --lib-dir src --file src/pit_cli.aln --link-exe build/alien-pit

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

build/test_core_dogfood: lib/pit_core.aln tests/test_core_dogfood.aln | build
	$(ALIEN) -O1 --lib-dir lib --file tests/test_core_dogfood.aln --link-exe build/test_core_dogfood

test-dogfood: build/test_core_dogfood
	./build/test_core_dogfood

test-rust: build/libpit.a
	@if command -v cargo >/dev/null 2>&1; then \
	  cargo test --manifest-path bindings/rust/Cargo.toml; \
	else \
	  echo "SKIP: cargo not found (test-rust)"; \
	fi

test-mcp:
	node tests/test_mcp.mjs

test: all check test-dogfood test-rust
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
	cp docs/schema/report-v3.schema.json site/schema/report-v3.schema.json
	cp benchmarks/redteam_hardening_vitals.json site/benchmarks/redteam_hardening_vitals.json
	cp benchmarks/mutation_matrix_24axes.json site/benchmarks/mutation_matrix_24axes.json

release-bundle: build/alien-pit.wasm
	rm -rf $(RELEASE_DIR)
	mkdir -p $(RELEASE_DIR)
	cp build/alien-pit.wasm $(RELEASE_DIR)/alien-pit.wasm
	cp include/alien_pit.h $(RELEASE_DIR)/alien_pit.h
	cp lib/pit_core.aln $(RELEASE_DIR)/pit_core.aln
	cp src/pit_html.aln $(RELEASE_DIR)/pit_html.aln
	cp src/pit_cli.aln $(RELEASE_DIR)/pit_cli.aln
	cp mcp/server.mjs $(RELEASE_DIR)/mcp-server.mjs
	cp skills/alien-pit/SKILL.md $(RELEASE_DIR)/SKILL.md
	cp llms.txt $(RELEASE_DIR)/llms.txt
	cp llms-full.txt $(RELEASE_DIR)/llms-full.txt
	cp docs/schema/report-v2.schema.json $(RELEASE_DIR)/report-v2.schema.json
	cp docs/schema/report-v3.schema.json $(RELEASE_DIR)/report-v3.schema.json
	cp server.json $(RELEASE_DIR)/server.json
	cp action.yml $(RELEASE_DIR)/action.yml
	cp docs/COMPETITOR_24AXIS_REPORT.md $(RELEASE_DIR)/COMPETITOR_24AXIS_REPORT.md
	cp benchmarks/mutation_matrix_24axes.json $(RELEASE_DIR)/mutation_matrix_24axes.json
	cp benchmarks/rounds_10_log.json $(RELEASE_DIR)/rounds_10_log.json
	(cd $(RELEASE_DIR) && \
	  if command -v sha256sum >/dev/null 2>&1; then \
	    sha256sum COMPETITOR_24AXIS_REPORT.md SKILL.md action.yml alien-pit.wasm alien_pit.h llms-full.txt llms.txt mcp-server.mjs mutation_matrix_24axes.json pit_cli.aln pit_core.aln pit_html.aln report-v2.schema.json report-v3.schema.json rounds_10_log.json server.json > SHA256SUMS.txt; \
	  else \
	    shasum -a 256 COMPETITOR_24AXIS_REPORT.md SKILL.md action.yml alien-pit.wasm alien_pit.h llms-full.txt llms.txt mcp-server.mjs mutation_matrix_24axes.json pit_cli.aln pit_core.aln pit_html.aln report-v2.schema.json report-v3.schema.json rounds_10_log.json server.json > SHA256SUMS.txt; \
	  fi)

repro:
	./tools/repro.sh

clean:
	rm -rf build dist
