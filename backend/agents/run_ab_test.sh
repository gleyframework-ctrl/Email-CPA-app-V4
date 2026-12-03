#!/bin/bash
cd /opt/warmup
# Assumes you have a merged_leads.csv and two subject lines
python3 ab_test_optimizer.py leads/merged_final.csv "Bathroom Remodel Quote" "Renovation Financing Options" >> /var/log/ab_test.log 2>&1
