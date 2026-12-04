#!/bin/bash
v=$1; s=$2; seed=$3
env $( [ "$v" != "-" ] && echo FAIR_VARIANT=$v ) $( [ "$s" != "-" ] && echo FAIR_SLACK=$s ) node ./fairrun.js $seed 10 >> ./results.jsonl 2>>./err.log
