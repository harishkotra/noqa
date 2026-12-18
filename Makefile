.PHONY: setup run analyze bench report web test

setup:
	cd engine && python3 -m venv .venv && .venv/bin/pip install -e .
	cd web && npm install

run:
	cd engine && .venv/bin/noqascan run

analyze:
	cd engine && .venv/bin/noqascan analyze --rule E402

bench:
	cd engine && .venv/bin/noqascan bench --rule E402

report:
	cd engine && .venv/bin/noqascan report

web:
	cd web && npm run dev

test:
	cd engine && .venv/bin/python -m pytest -q
