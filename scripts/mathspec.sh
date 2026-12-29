#!/usr/bin/env bash
# Take the schema and the examples from the mathspec release that package.json names under "mathspec".
# The schema is committed, because the package ships it. The examples stay in .mathspec/, for the tests and the demo.
set -euo pipefail
cd "$(dirname "$0")/.."
tag=$(node -p "require('./package.json').mathspec")
rm -rf .mathspec
git -c advice.detachedHead=false clone --quiet --depth 1 --branch "$tag" https://github.com/energy-models/mathspec .mathspec
cp .mathspec/schema/mathspec.schema.json src/mathspec.schema.json
echo "mathspec $tag"
