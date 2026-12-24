cd "$(dirname "$0")"
D=101 REPS=5 timeout 200 node --no-warnings bench-e2e.ts none
D=102 REPS=2 timeout 200 node --no-warnings bench-e2e.ts "Luna none"
D=103 REPS=2 timeout 280 node --no-warnings bench-e2e.ts "Luna low"
D=104 REPS=2 timeout 400 node --no-warnings bench-e2e.ts "Terra low"
uptime
