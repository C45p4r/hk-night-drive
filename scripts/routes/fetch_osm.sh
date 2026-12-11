#!/bin/sh
# Downloads the OpenStreetMap data export_routes.py reads, into the folder given (default: ./osm).
# The public Overpass server is often busy: rerun if a file comes back as an error page.
set -e
out=${1:-osm}; mkdir -p "$out"
api=https://overpass-api.de/api/interpreter
curl -s -m 180 --data-urlencode 'data=[out:json][timeout:170];(way["highway"~"motorway|trunk|primary|secondary|tertiary|unclassified|residential|service|_link"](22.274,114.178,22.298,114.215););out tags geom;' $api -o "$out/roads.json"
curl -s -m 180 --data-urlencode 'data=[out:json][timeout:120];(node["highway"~"traffic_signals|stop|give_way|crossing"](22.274,114.178,22.298,114.215);node["barrier"](22.274,114.178,22.298,114.215););out;' $api -o "$out/nodes.json"
