#!/bin/bash
cd /opt/warmup
python3 -c "
import sys
sys.path.insert(0, '/opt/warmup')
try:
    from virtual_team_v4 import Analyst
    Analyst().decide_scale_pause()
except Exception as e:
    print(f'Analyst error: {e}')
" >> /var/log/analyst.log 2>&1
