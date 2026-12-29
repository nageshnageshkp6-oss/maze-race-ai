# Maze Race: You vs. AI

A neon arcade maze game where you race against classic pathfinding algorithms (**BFS**, **DFS**, and **A\***), pit them against each other in battle mode, predict winners for virtual coins, or challenge a friend in multiplayer.

## Live Demo
- **Play here:** [YOUR_AI_STUDIO_LINK]

## Features
- **You vs. AI Race:** Randomly generated mazes (Easy, Medium, Hard) with keyboard (`WASD` / Arrow keys) and mobile touch controls.
- **Visual AI Brain:** Watch the exact cells **BFS**, **DFS**, and **A\*** explore in real time with an adjustable speed slider.
- **AI vs. AI Battle Mode:** Run all three algorithms simultaneously on the same maze and compare **Cells Explored**, **Path Length**, and **Time (ms)**.
- **Virtual Coin Predictions:** Stake free virtual in-game coins *(no real money)* on which algorithm finishes first, with dynamic multipliers and win streaks saved in `localStorage`.
- **Edit Walls & Fog of War:** Draw/erase custom walls to test the AI, or toggle Fog of War for a limited visibility challenge.
- **Multiplayer Modes:** Race on the same keyboard (**Local 2P**: `WASD` vs. Arrow Keys) or share a 4-letter **Online Room Code**.
- **Shareable Result Card:** Copy a quick Wordle-style summary of your run to challenge friends.

## Built With
- React, Tailwind CSS & Google AI Studio (Build mode)

## What I Learned
This is Project #2 in my 1st-year B.Tech AI/ML journey. Through building it, I explored how **BFS**, **DFS**, and **A\*** search a grid differently, why A\* usually wins on shortest path while DFS can occasionally get lucky, and how to package an interactive project cleanly on GitHub.
