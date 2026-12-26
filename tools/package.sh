#!/bin/sh
# Packs the files the theme needs into Quartz.zip, from the last commit.
cd "$(dirname "$0")/.." || exit 1
git archive --format=zip --prefix=Quartz/ -o "${1:-Quartz.zip}" HEAD \
  LICENSE skin.json colors.css options ':(glob)quartz.*.css' ':(glob)quartz.*.js' \
  src/icons/LICENSE assets/splash.jpg tools/splash.ps1
