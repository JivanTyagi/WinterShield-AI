build-Backend:
	npm ci --workspace backend --omit=dev --omit=optional --no-bin-links --ignore-scripts --no-audit --no-fund --os=linux --cpu=x64
	node package.mjs "$(ARTIFACTS_DIR)"
