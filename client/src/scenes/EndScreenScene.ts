import Phaser from 'phaser';
import { MatchEndMessage, MessageType, RoomUpdateMessage } from '../../../shared';
import { networkManager } from '../network/session';

export class EndScreenScene extends Phaser.Scene {
  private result: MatchEndMessage | null = null;

  private winnerText!: Phaser.GameObjects.Text;
  private leaderboardText!: Phaser.GameObjects.Text;
  private statusText!: Phaser.GameObjects.Text;

  private readonly onMatchEnd = (message: any) => {
    this.result = message as MatchEndMessage;
    this.renderResult();
  };

  private readonly onRoomUpdate = (message: any) => {
    const room = (message as RoomUpdateMessage).room;
    if (room.phase === 'lobby') {
      this.scene.start('LobbyScene');
    } else if (room.phase === 'in_game') {
      this.scene.start('GameScene');
    }
  };

  private readonly onError = (message: any) => {
    this.statusText.setText((message as { message: string }).message || 'Request failed.');
  };

  constructor() {
    super({ key: 'EndScreenScene' });
  }

  public create(): void {
    this.drawBackdrop();

    this.add
      .text(this.cameras.main.width / 2, 78, 'Match Complete', {
        fontFamily: 'Georgia, Times New Roman, serif',
        fontSize: '58px',
        color: '#fce8be',
        stroke: '#3e1f0a',
        strokeThickness: 6,
      })
      .setOrigin(0.5);

    this.winnerText = this.add
      .text(this.cameras.main.width / 2, 170, 'Waiting for final stats...', {
        fontFamily: 'Trebuchet MS, Verdana, sans-serif',
        fontSize: '30px',
        color: '#fff5e0',
      })
      .setOrigin(0.5);

    this.leaderboardText = this.add
      .text(this.cameras.main.width / 2, 255, '', {
        fontFamily: 'Trebuchet MS, Verdana, sans-serif',
        fontSize: '22px',
        color: '#ffffff',
        align: 'center',
        lineSpacing: 8,
      })
      .setOrigin(0.5, 0);

    const playAgainButton = this.createActionButton(260, 610, 260, 56, 0x176b55, 'Play Again', () => {
      const room = networkManager.getLatestRoomState();
      const localId = networkManager.getPlayerId();
      if (room && room.hostId === localId) {
        networkManager.startMatch();
      } else {
        networkManager.playAgain();
        this.statusText.setText('Ready for rematch. Waiting for host...');
      }
    });

    const returnButton = this.createActionButton(540, 610, 260, 56, 0x6f4620, 'Return To Lobby', () => {
      const room = networkManager.getLatestRoomState();
      const localId = networkManager.getPlayerId();
      if (room && room.hostId === localId) {
        networkManager.returnToLobby();
      } else {
        this.statusText.setText('Only the host can return everyone to lobby.');
      }
    });

    playAgainButton.setDepth(20);
    returnButton.setDepth(20);

    this.statusText = this.add
      .text(this.cameras.main.width / 2, 575, '', {
        fontFamily: 'Trebuchet MS, Verdana, sans-serif',
        fontSize: '18px',
        color: '#ffd8b2',
      })
      .setOrigin(0.5);

    networkManager.on(MessageType.MATCH_END, this.onMatchEnd);
    networkManager.on(MessageType.ROOM_UPDATE, this.onRoomUpdate);
    networkManager.on(MessageType.ERROR, this.onError);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      networkManager.off(MessageType.MATCH_END, this.onMatchEnd);
      networkManager.off(MessageType.ROOM_UPDATE, this.onRoomUpdate);
      networkManager.off(MessageType.ERROR, this.onError);
    });

    this.result = networkManager.getLatestMatchEnd();
    this.renderResult();
  }

  private drawBackdrop(): void {
    const g = this.add.graphics();
    const w = this.cameras.main.width;
    const h = this.cameras.main.height;

    g.fillGradientStyle(0x32140f, 0x4a1d11, 0x75341c, 0x75341c, 1);
    g.fillRect(0, 0, w, h);

    for (let i = 0; i < 28; i++) {
      const x = Math.random() * w;
      const y = Math.random() * h;
      g.fillStyle(i % 2 === 0 ? 0xffcd7a : 0xff8b5f, 0.08);
      g.fillCircle(x, y, 30 + Math.random() * 120);
    }
  }

  private renderResult(): void {
    if (!this.result) {
      this.winnerText.setText('Waiting for match result...');
      this.leaderboardText.setText('');
      return;
    }

    if (this.result.winnerName) {
      this.winnerText
        .setText(`Winner: ${this.result.winnerName}`)
        .setColor('#fff2b8')
        .setFontStyle('bold');
    } else {
      this.winnerText.setText('No winner').setColor('#ffd7be').setFontStyle('normal');
    }

    const lines: string[] = ['Leaderboard'];
    for (let i = 0; i < this.result.leaderboard.length; i++) {
      const item = this.result.leaderboard[i];
      const highlight = item.playerId === this.result.winnerId ? ' <<' : '';
      const botTag = item.isBot ? ' [BOT]' : '';
      lines.push(
        `${i + 1}. ${item.name}${botTag} | K:${item.kills} D:${item.deaths} | Best Streak:${item.bestKillStreak}${highlight}`
      );
    }

    this.leaderboardText.setText(lines.join('\n'));
  }

  private createActionButton(
    x: number,
    y: number,
    width: number,
    height: number,
    color: number,
    label: string,
    onClick: () => void
  ): Phaser.GameObjects.Rectangle {
    const button = this.add.rectangle(x, y, width, height, color, 0.95).setOrigin(0, 0);
    button.setStrokeStyle(2, 0xffffff, 0.25);
    button.setInteractive({ useHandCursor: true });

    const text = this.add
      .text(x + width / 2, y + height / 2, label, {
        fontFamily: 'Trebuchet MS, Verdana, sans-serif',
        fontSize: '22px',
        color: '#ffffff',
      })
      .setOrigin(0.5)
      .setDepth(21);

    button.on('pointerover', () => {
      button.setScale(1.02);
      text.setScale(1.02);
    });

    button.on('pointerout', () => {
      button.setScale(1);
      text.setScale(1);
    });

    button.on('pointerdown', () => onClick());

    return button;
  }
}
