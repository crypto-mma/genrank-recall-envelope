.PHONY: test typecheck unit bench hygiene og capture dev

test: typecheck unit

typecheck:
	npm run typecheck

unit:
	npm test

bench:
	npm run --silent bench

hygiene:
	npm run hygiene

og:
	npm run og

capture:
	npm run capture

dev:
	npm run dev
