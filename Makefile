.PHONY: test typecheck unit hygiene capture dev

test: typecheck unit

typecheck:
	npm run typecheck

unit:
	npm test

hygiene:
	npm run hygiene

capture:
	npm run capture

dev:
	npm run dev
