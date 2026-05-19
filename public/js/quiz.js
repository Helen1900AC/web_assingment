document.addEventListener('DOMContentLoaded', () => {
            // DOM elements
            const screens = {
                login: document.getElementById('login-screen'),
                lobby: document.getElementById('lobby-screen'),
                game: document.getElementById('game-screen'),
                result: document.getElementById('result-screen'),
                final: document.getElementById('final-screen')
            };

            const playerNameInput = document.getElementById('player-name');
            const loginBtn = document.getElementById('login-btn');
            const playerList = document.getElementById('player-list');
            const challengeContainer = document.getElementById('challenge-container');
            const questionText = document.getElementById('question-text');
            const questionImage = document.getElementById('question-image');
            const optionsContainer = document.getElementById('options-container');
            const timerBar = document.getElementById('timer-bar');
            const yourScoreElement = document.getElementById('your-score');
            const opponentScoreElement = document.getElementById('opponent-score');
            const roundResult = document.getElementById('round-result');
            const yourRoundScore = document.getElementById('your-round-score');
            const opponentRoundScore = document.getElementById('opponent-round-score');
            const nextRoundTimer = document.getElementById('next-round-timer');
            const finalResult = document.getElementById('final-result');
            const playAgainBtn = document.getElementById('play-again-btn');

            // Game state
            let socket;
            let playerName;
            let currentGameId;
            let currentQuestion;
            let opponentName;
            let roundTimer;
            let playerScore = 0;
            let opponentScore = 0;


            // Initialize
            init();

            function init() {
                // Connect to Socket.IO server
                socket = io();

                // Connection events
                socket.on('connect', () => {
                    console.log('Connected to server:', socket.id);
                    loginBtn.disabled = false;
                });

                socket.on('connect_error', (err) => {
                    console.error('Connection error:', err);
                    alert('Server connection failed. Please refresh and try again.');
                });

                // Game events
                socket.on('login-success', handleLoginSuccess);
                socket.on('player-list', updatePlayerList);
                socket.on('challenge-received', showChallengeNotification);
                socket.on('challenge-sent', showChallengeSent);
                socket.on('challenge-rejected', showChallengeRejected);
                socket.on('game-starting', handleGameStarting);
                socket.on('game-started', handleGameStarted);
                socket.on('new-question', showNewQuestion);
                socket.on('timer-update', updateTimer);
                socket.on('round-result', showRoundResult);
                socket.on('game-ended', showFinalResult);

                // Button events
                loginBtn.addEventListener('click', handleLogin);
                playAgainBtn.addEventListener('click', handlePlayAgain);
            }

            function handleLogin() {
                playerName = playerNameInput.value.trim();
                if (!playerName) {
                    playerNameInput.style.border = '2px solid red';
                    return;
                }

                loginBtn.disabled = true;
                loginBtn.textContent = 'Connecting...';
                socket.emit('login', playerName);
            }

            function handleLoginSuccess(name) {
                playerName = name;
                showScreen('lobby');
                loginBtn.textContent = 'Join Game';
            }

            function updatePlayerList(players) {
                const availablePlayers = players.filter(p =>
                    p.id !== socket.id && p.status === 'available'
                );

                if (availablePlayers.length === 0) {
                    playerList.innerHTML = '<li class="empty">No other players online</li>';
                } else {
                    playerList.innerHTML = availablePlayers.map(player => `
                <li>
                    <span>${player.name}</span>
                    <button class="challenge-btn" data-id="${player.id}">Challenge</button>
                </li>
            `).join('');

                    // Add challenge button events
                    document.querySelectorAll('.challenge-btn').forEach(btn => {
                        btn.addEventListener('click', () => {
                            const targetId = btn.dataset.id;
                            socket.emit('challenge', targetId);
                        });
                    });
                }
            }

            function showChallengeNotification({ challengerId, challengerName }) {
                challengeContainer.innerHTML = `
            <div class="challenge-notification">
                <p>${challengerName} has challenged you!</p>
                <div class="challenge-buttons">
                    <button id="accept-challenge" data-id="${challengerId}">Accept</button>
                    <button id="reject-challenge">Reject</button>
                </div>
            </div>
        `;

                document.getElementById('accept-challenge').addEventListener('click', () => {
                    socket.emit('challenge-response', {
                        challengerId,
                        accept: true
                    });
                    challengeContainer.innerHTML = '<p>Challenge accepted! Starting game...</p>';
                });

                document.getElementById('reject-challenge').addEventListener('click', () => {
                    socket.emit('challenge-response', {
                        challengerId,
                        accept: false
                    });
                    challengeContainer.innerHTML = '<p class="empty">No active challenges</p>';
                });
            }

            function showChallengeSent(opponentName) {
                challengeContainer.innerHTML = `
            <p>Challenge sent to ${opponentName}. Waiting for response...</p>
        `;
            }

            function showChallengeRejected(opponentName) {
                challengeContainer.innerHTML = `
            <p>${opponentName} rejected your challenge.</p>
            <button id="ok-btn">OK</button>
        `;

                document.getElementById('ok-btn').addEventListener('click', () => {
                    challengeContainer.innerHTML = '<p class="empty">No active challenges</p>';
                });
            }

            function handleGameStarting({ gameId, opponentName, isChallenger }) {
                currentGameId = gameId;
                opponentName = opponentName;

                showScreen('game');
                challengeContainer.innerHTML = '<p class="empty">No active challenges</p>';
            }

            function handleGameStarted({ gameId, opponentName }) {
                currentGameId = gameId;
                opponentName = opponentName;
                playerScore = 0;
                opponentScore = 0;

                updateScores();
            }

            function showNewQuestion({ question, questionNumber, totalQuestions }) {
                currentQuestion = question;
                showScreen('game');

                // Update question info
                questionText.textContent = `${questionNumber}/${totalQuestions}: ${question.text}`;

                // Update image
                if (question.image) {
                    questionImage.src = `images/${question.image}`;
                    questionImage.style.display = 'block';
                } else {
                    questionImage.style.display = 'none';
                }

                // Update options
                optionsContainer.innerHTML = '';
                question.options.forEach((option, index) => {
                    const button = document.createElement('button');
                    button.className = 'option-btn';
                    button.textContent = option;
                    button.dataset.index = index;
                    button.addEventListener('click', () => selectAnswer(index));
                    optionsContainer.appendChild(button);
                });
            }

            function updateTimer(percentage) {
                timerBar.style.width = `${percentage}%`;
            }

            function selectAnswer(answerIndex) {
                if (!currentQuestion) return;

                // Disable all buttons
                const buttons = document.querySelectorAll('.option-btn');
                buttons.forEach(btn => {
                    btn.disabled = true;
                    if (parseInt(btn.dataset.index) === currentQuestion.correctAnswer) {
                        btn.classList.add('correct');
                    } else if (parseInt(btn.dataset.index) === answerIndex &&
                        answerIndex !== currentQuestion.correctAnswer) {
                        btn.classList.add('incorrect');
                    }
                });

                // Send answer to server
                socket.emit('answer', {
                    gameId: currentGameId,
                    answerIndex: answerIndex
                });
            }

            function showRoundResult({ correctAnswer, yourAnswer, yourScore, opponentScore, isCorrect }) {
                playerScore = yourScore;
                opponentScore = opponentScore;

                showScreen('result');
                updateScores();

                // Show result message
                if (isCorrect) {
                    roundResult.innerHTML = `
                <p>Correct! 🎉</p>
                <p>The right answer was: ${currentQuestion.options[correctAnswer]}</p>
            `;
                } else {
                    roundResult.innerHTML = `
                <p>Incorrect! 😞</p>
                <p>The right answer was: ${currentQuestion.options[correctAnswer]}</p>
                ${yourAnswer !== -1 ? `<p>You answered: ${currentQuestion.options[yourAnswer]}</p>` : ''}
            `;
        }
        
        // Update scores
        yourRoundScore.textContent = yourScore;
        opponentRoundScore.textContent = opponentScore;
        
        // Start countdown for next round
        let countdown = 5;
        nextRoundTimer.textContent = `Next round starting in ${countdown} seconds...`;
        
        const timer = setInterval(() => {
            countdown--;
            nextRoundTimer.textContent = `Next round starting in ${countdown} seconds...`;
            
            if (countdown <= 0) {
                clearInterval(timer);
            }
        }, 1000);
    }

    function showFinalResult({ yourScore, opponentScore, winner, isTie }) {
        playerScore = yourScore;
        opponentScore = opponentScore;
        
        showScreen('final');
        updateScores();
        
        if (isTie) {
            finalResult.innerHTML = `
                <p>It's a tie! 🤝</p>
                <p>Final score: ${yourScore} - ${opponentScore}</p>
            `;
        } else if (winner === playerName) {
            finalResult.innerHTML = `
                <p>You win! 🏆</p>
                <p>Final score: ${yourScore} - ${opponentScore}</p>
            `;
        } else {
            finalResult.innerHTML = `
                <p>${opponentName} wins! 🎉</p>
                <p>Final score: ${yourScore} - ${opponentScore}</p>
            `;
        }
    }

    function handlePlayAgain() {
        showScreen('lobby');
    }

    function updateScores() {
        yourScoreElement.textContent = `You: ${playerScore}`;
        opponentScoreElement.textContent = `${opponentName}: ${opponentScore}`;
    }

    function showScreen(screenName) {
        // Hide all screens
        Object.values(screens).forEach(screen => {
            screen.classList.add('hidden');
        });
        
        // Show the requested screen
        screens[screenName].classList.remove('hidden');
    }
});