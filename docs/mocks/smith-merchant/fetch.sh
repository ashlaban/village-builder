#!/bin/bash
cd /home/user/runs/gh
for r in 49009886268 49010536196 49011882383; do
  gh api "repos/ashlaban/village-builder/actions/runs/$r/artifacts?per_page=100" --jq '.artifacts[]|[.id,.name]|@tsv' | while read id name; do
    [ -d "$name" ] && continue
    mkdir -p "$name" && gh api repos/ashlaban/village-builder/actions/artifacts/$id/zip > "$name.zip" && (cd "$name" && unzip -qo "../$name.zip") && rm "$name.zip"
  done
done
ls
