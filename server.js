const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const path = require('path');
const fs = require('fs');

const app = express();
const server = http.createServer(app);
const io = socketIo(server);

// Serve static files from public directory
app.use(express.static(path.join(__dirname, 'public')));

// Load questions from JSON file
const questions = JSON.parse(fs.readFileSync('questions.json', 'utf8'));

// Game state
const players = {};
const games = {};
const challenges = {};

io.on('connection', (socket) => {
    console.log('New client connected:', socket.id);

    // Player login
    socket.on('login', (playerName) => {
        players[socket.id] = {
            name: playerName,
            socket: socket,
            status: 'available'
        };
        socket.emit('login-success', playerName);
        updatePlayerList();
    });

    // Challenge another player
    socket.on('challenge', (targetSocketId) => {
        const challenger = players[socket.id];
        const target = players[targetSocketId];

        if (target && target.status === 'available') {
            challenges[targetSocketId] = {
                challengerId: socket.id,
                challengerName: challenger.name,
                status: 'pending'
            };

            target.socket.emit('challenge-received', {
                challengerId: socket.id,
                challengerName: challenger.name
            });

            socket.emit('challenge-sent', target.name);
        }
    });

    // Respond to challenge
    socket.on('challenge-response', ({ challengerId, accept }) => {
        const challenger = players[challengerId];
        const player = players[socket.id];

        if (challenger && player && challenges[socket.id]) {
            if (accept) {
                // Create a new game
                const gameId = `game-${Date.now()}`;
                const game = {
                    id: gameId,
                    players: {
                        [socket.id]: {
                            score: 0,
                            name: player.name
                        },
                        [challengerId]: {
                            score: 0,
                            name: challenger.name
                        }
                    },
                    questions: [],
                    currentQuestionIndex: 0,
                    status: 'starting'
                };

                // Select 5 unique random questions
                const questionPool = [...questions];
                for (let i = 0; i < 5 && questionPool.length > 0; i++) {
                    const randomIndex = Math.floor(Math.random() * questionPool.length);
                    game.questions.push(questionPool.splice(randomIndex, 1)[0]);
                }

                games[gameId] = game;

                // Update player statuses
                player.status = 'in-game';
                challenger.status = 'in-game';

                // Notify players
                socket.emit('game-starting', {
                    gameId,
                    opponentName: challenger.name,
                    isChallenger: false
                });

                challenger.socket.emit('game-starting', {
                    gameId,
                    opponentName: player.name,
                    isChallenger: true
                });

                // Start the game after a short delay
                setTimeout(() => startGame(gameId), 2000);
            }

            // Remove the challenge
            delete challenges[socket.id];
            updatePlayerList();
        }
    });

    // Player answer
    socket.on('answer', ({ gameId, answerIndex }) => {
        const game = games[gameId];
        if (!game || game.status !== 'question') return;

        const player = game.players[socket.id];
        if (!player || player.answered) return;

        const question = game.questions[game.currentQuestionIndex - 1];
        const isCorrect = answerIndex === question.correctAnswer;

        // Mark player as answered
        player.answered = true;
        player.lastAnswer = {
            index: answerIndex,
            isCorrect,
            time: Date.now()
        };

        // Check if both players have answered
        checkRoundCompletion(gameId);
    });

    // Disconnect handler
    socket.on('disconnect', () => {
        if (players[socket.id]) {
            // Handle player disconnection during game
            for (const gameId in games) {
                if (games[gameId].players[socket.id]) {
                    const opponentId = Object.keys(games[gameId].players).find(id => id !== socket.id);
                    if (opponentId && players[opponentId]) {
                        players[opponentId].socket.emit('opponent-disconnected');
                        players[opponentId].status = 'available';
                    }
                    delete games[gameId];
                    break;
                }
            }

            delete players[socket.id];
            updatePlayerList();
        }

        // Clean up any challenges
        if (challenges[socket.id]) {
            const challenger = players[challenges[socket.id].challengerId];
            if (challenger) {
                challenger.socket.emit('challenge-rejected', players[socket.id] ? players[socket.id].name : 'Opponent');
            }
            delete challenges[socket.id];
        }
    });
});

// Helper functions

function updatePlayerList() {
    const playerList = Object.entries(players).map(([id, player]) => ({
        id,
        name: player.name,
        status: player.status
    }));

    io.emit('player-list', playerList);
}

function startGame(gameId) {
    const game = games[gameId];
    if (!game) return;

    game.status = 'in-progress';

    // Notify players game has started
    Object.keys(game.players).forEach(playerId => {
        const opponent = Object.values(game.players).find(p => p.name !== game.players[playerId].name);
        players[playerId].socket.emit('game-started', {
            gameId,
            opponentName: opponent ? opponent.name : 'Opponent'
        });
    });

    // Start first question
    nextQuestion(gameId);
}

function nextQuestion(gameId) {
    const game = games[gameId];
    if (!game) return;

    // Clear any existing timers
    if (game.questionTimer) clearTimeout(game.questionTimer);
    if (game.timerInterval) clearInterval(game.timerInterval);

    // Check if game should end
    if (game.currentQuestionIndex >= game.questions.length) {
        endGame(gameId);
        return;
    }

    // Reset player answer states
    Object.values(game.players).forEach(player => {
        player.answered = false;
        delete player.lastAnswer;
    });

    // Set current question
    game.currentQuestion = game.questions[game.currentQuestionIndex];
    game.status = 'question';
    game.currentQuestionIndex++;

    // Send question to players
    Object.keys(game.players).forEach(playerId => {
        players[playerId].socket.emit('new-question', {
            question: game.currentQuestion,
            questionNumber: game.currentQuestionIndex,
            totalQuestions: game.questions.length
        });
    });

    // Start timer (15 seconds per question)
    const questionTime = 15000;
    game.questionTimer = setTimeout(() => {
        checkRoundCompletion(gameId);
    }, questionTime);

    // Update timer bar for clients
    const startTime = Date.now();
    game.timerInterval = setInterval(() => {
        const elapsed = Date.now() - startTime;
        const remaining = Math.max(0, questionTime - elapsed);
        const percentage = (remaining / questionTime) * 100;

        Object.keys(game.players).forEach(playerId => {
            players[playerId].socket.emit('timer-update', percentage);
        });

        if (remaining <= 0) {
            clearInterval(game.timerInterval);
        }
    }, 100);
}

function checkRoundCompletion(gameId) {
    const game = games[gameId];
    if (!game || game.status !== 'question') return;

    // Clear timers
    clearTimeout(game.questionTimer);
    clearInterval(game.timerInterval);

    // Check if both players have answered or time is up
    const allAnswered = Object.values(game.players).every(player => player.answered);
    const timeIsUp = !allAnswered;

    if (timeIsUp) {
        // Mark unanswered players
        Object.values(game.players).forEach(player => {
            if (!player.answered) {
                player.answered = true;
                player.lastAnswer = {
                    index: -1,
                    isCorrect: false,
                    time: Date.now()
                };
            }
        });
    }

    // Calculate scores
    const playersData = Object.entries(game.players).map(([id, player]) => ({
        id,
        name: player.name,
        answer: player.lastAnswer,
        score: player.score
    }));

    // Determine who answered first (if both correct)
    const correctPlayers = playersData.filter(p => p.answer.isCorrect);
    if (correctPlayers.length > 1) {
        correctPlayers.sort((a, b) => a.answer.time - b.answer.time);
    }

    // Update scores
    if (correctPlayers.length > 0) {
        // First correct answer gets 2 points
        game.players[correctPlayers[0].id].score += 2;

        // Other correct answers get 1 point
        for (let i = 1; i < correctPlayers.length; i++) {
            game.players[correctPlayers[i].id].score += 1;
        }
    }

    // Send round results
    game.status = 'showing-results';
    Object.keys(game.players).forEach(playerId => {
        const player = game.players[playerId];
        const opponent = Object.values(game.players).find(p => p.name !== player.name);

        players[playerId].socket.emit('round-result', {
            correctAnswer: game.currentQuestion.correctAnswer,
            yourAnswer: player.lastAnswer.index,
            yourScore: player.score,
            opponentScore: opponent.score,
            isCorrect: player.lastAnswer.isCorrect
        });
    });

    // Start next question after delay
    setTimeout(() => nextQuestion(gameId), 5000);
}

function endGame(gameId) {
    const game = games[gameId];
    if (!game) return;

    // Clear any timers
    if (game.questionTimer) clearTimeout(game.questionTimer);
    if (game.timerInterval) clearInterval(game.timerInterval);

    // Determine winner
    const [player1, player2] = Object.values(game.players);
    let winner = null;
    let isTie = false;

    if (player1.score > player2.score) {
        winner = player1.name;
    } else if (player2.score > player1.score) {
        winner = player2.name;
    } else {
        isTie = true;
    }

    // Notify players
    Object.keys(game.players).forEach(playerId => {
        const player = game.players[playerId];
        const opponent = Object.values(game.players).find(p => p.name !== player.name);

        players[playerId].socket.emit('game-ended', {
            yourScore: player.score,
            opponentScore: opponent.score,
            winner: isTie ? null : winner,
            isTie
        });

        // Reset player status
        players[playerId].status = 'available';
    });

    // Clean up game
    delete games[gameId];
    updatePlayerList();
}

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});