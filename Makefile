.PHONY: all data pipeline test dashboard

all: pipeline test dashboard

data:
	python3 scripts/fetch_external.py

pipeline:
	python3 scripts/run_pipeline.py

test:
	python3 -m unittest discover tests
	cd dashboard && npm test

dashboard:
	cd dashboard && npm install && python3 ../scripts/build_world.py && npm run build
