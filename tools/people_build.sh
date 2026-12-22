#!/bin/bash
# people_build.sh <raw> <work> <python> <meshoptimizer/index.js> [names]: makes everything in public/people
cd "$(dirname "$0")"; mkdir -p ../public/people "$2"; [ -f "$2/people_ao.dylib" ] || cc -O3 -shared -o "$2/people_ao.dylib" people_ao.c
if [ -n "$5" ]; then "$3" people.py "$1" "$2" ../public/people $5; else for n in w1,w2,w3,skins w4,w5,w6 w7,w8,m1 m2,m3,m4 m5,m6,m7 c1,c2; do "$3" people.py "$1" "$2" ../public/people $n & done; wait; fi
node people_pack.mjs "$2" ../public/people/people.bin "$4" && "$3" people_tex.py "$2" ../public/people
