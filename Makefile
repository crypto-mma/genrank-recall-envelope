.PHONY: test typecheck unit hygiene og capture dev

test: typecheck unit

typecheck:
	npm run typecheck

unit:
	npm test

hygiene:
	npm run hygiene

og:
	npm run og

capture:
	npm run capture

dev:
	npm run dev
