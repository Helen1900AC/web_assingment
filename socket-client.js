// // 连接到服务器
// const socket = io();

// // 注册玩家
// document.getElementById('name-submit').addEventListener('click', () => {
//   const playerName = document.getElementById('name-input').value;
//   socket.emit('register', playerName);
// });

// // 接收在线玩家列表
// socket.on('player-list', (players) => {
//   const list = document.getElementById('online-players');
//   list.innerHTML = players.map(p => 
//     `<button onclick="challengePlayer('${p.name}')">${p.name}</button>`
//   ).join('');
// });

// // 挑战其他玩家
// function challengePlayer(targetName) {
//   socket.emit('challenge', targetName);
// }
// This file is intentionally left blank as all socket logic is in quiz.js
// Alternatively, you could move all socket-related code here if you prefer

// If you want to separate socket logic, you could do something like this:
/*
class SocketClient {
    constructor() {
        this.socket = io();
    }

    on(event, callback) {
        this.socket.on(event, callback);
    }

    emit(event, data) {
        this.socket.emit(event, data);
    }

    // Add other socket methods as needed
}

const socketClient = new SocketClient();
export default socketClient;
*/