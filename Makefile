HOST := 127.0.0.1
PORT := 8888
URL  := http://$(HOST):$(PORT)/

.PHONY: run

run:
	@echo "Serving PlaylistPort at $(URL)"
	@if command -v node >/dev/null 2>&1; then \
		node server.js; \
	elif command -v python3 >/dev/null 2>&1; then \
		echo "node not found: serving static only, Plex will not work"; \
		python3 -m http.server $(PORT) --bind $(HOST); \
	elif command -v python >/dev/null 2>&1; then \
		echo "node not found: serving static only, Plex will not work"; \
		python -m http.server $(PORT) --bind $(HOST); \
	else \
		echo "Need node or python to serve. Install one and retry."; \
		exit 1; \
	fi
