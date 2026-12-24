.PHONY: test typecheck unit bench hygiene og design capture dev

test: typecheck unit

typecheck:
	npm run typecheck

unit:
	npm test

bench:
	npm run --silent bench

hygiene:
	npm run hygiene

design:
	npm run design-audit

og:
	npm run og

capture:
	npm run capture

dev:
	npm run dev
