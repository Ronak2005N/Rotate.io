import Phaser from 'phaser';
import { MessageType, RoomUpdateMessage, WelcomeMessage } from '../../../shared';
import { clientSession, networkManager } from '../network/session';

export class MainMenuScene extends Phaser.Scene {
  private nameInput!: Phaser.GameObjects.DOMElement;
  private statusText!: Phaser.GameObjects.Text;
  private transitioning: boolean = false;

  private readonly onRoomUpdate = (message: any) => {
    const room = (message as RoomUpdateMessage).room;
    if (room.phase === 'in_game') {
      this.transitionTo('GameScene');
    } else {
      this.transitionTo('LobbyScene');
    }
  };

  private readonly onWelcome = (message: any) => {
    const room = (message as WelcomeMessage).room;
    if (room.phase === 'in_game') {
      this.transitionTo('GameScene');
    } else {
      this.transitionTo('LobbyScene');
    }
  };

  private readonly onError = (message: any) => {
    this.statusText.setText((message as { message: string }).message || 'Request failed.');
  };

  constructor() {
    super({ key: 'MainMenuScene' });
  }

  public create(): void {
    this.transitioning = false;
    this.drawBackdrop();

    this.add
      .text(this.cameras.main.width / 2, 80, 'Rotate.io', {
        fontFamily: 'Georgia, Times New Roman, serif',
        fontSize: '68px',
        color: '#f5e9d5',
        stroke: '#081229',
        strokeThickness: 6,
      })
      .setOrigin(0.5);

    this.add
      .text(this.cameras.main.width / 2, 138, 'Room-based multiplayer shooter', {
        fontFamily: 'Trebuchet MS, Verdana, sans-serif',
        fontSize: '20px',
        color: '#d7f2ff',
      })
      .setOrigin(0.5);

    this.nameInput = this.add.dom(this.cameras.main.width / 2, 210).createFromHTML(
      '<input id="player-name" name="playerName" type="text" maxlength="20" placeholder="Enter your name" style="width:280px;height:40px;padding:8px 12px;font-size:18px;border-radius:10px;border:2px solid #1e6f8f;background:#f3f8fb;color:#0f2a3a;" />'
    );

    this.createActionButton(220, 340, 380, 52, 0x145a73, 'Play Multiplayer (Quick Join)', async () => {
      if (!(await this.connectIfNeeded())) return;
      const name = this.readPlayerName();
      clientSession.playerName = name;
      this.statusText.setText('Joining room...');
      networkManager.quickJoin(name);
    });

    this.createActionButton(220, 404, 182, 48, 0x1b7f64, 'Create Room', async () => {
      if (!(await this.connectIfNeeded())) return;
      const name = this.readPlayerName();
      clientSession.playerName = name;
      this.statusText.setText('Creating room...');
      networkManager.createRoom(name);
    });

    this.createActionButton(418, 404, 182, 48, 0x7a4a1e, 'Join Room', async () => {
      if (!(await this.connectIfNeeded())) return;
      const name = this.readPlayerName();
      const roomCode = this.promptRoomCode();
      if (roomCode === null) {
        this.statusText.setText('Join canceled.');
        return;
      }

      if (!roomCode) {
        this.statusText.setText('Please enter a room code.');
        return;
      }

      clientSession.playerName = name;
      this.statusText.setText(`Joining ${roomCode}...`);
      networkManager.joinRoom(name, roomCode);
    });

    this.createActionButton(220, 464, 380, 52, 0x843434, 'Play Single Player (Bots)', async () => {
      if (!(await this.connectIfNeeded())) return;
      const name = this.readPlayerName();
      clientSession.playerName = name;
      this.statusText.setText('Starting bot match...');
      networkManager.createRoom(name, undefined, true, 6);
    });

    this.statusText = this.add
      .text(this.cameras.main.width / 2, 536, '', {
        fontFamily: 'Trebuchet MS, Verdana, sans-serif',
        fontSize: '18px',
        color: '#ffd7a7',
      })
      .setOrigin(0.5);

    networkManager.clearLatestMatchEnd();

    networkManager.on(MessageType.ROOM_UPDATE, this.onRoomUpdate);
    networkManager.on(MessageType.WELCOME, this.onWelcome);
    networkManager.on(MessageType.ERROR, this.onError);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      networkManager.off(MessageType.ROOM_UPDATE, this.onRoomUpdate);
      networkManager.off(MessageType.WELCOME, this.onWelcome);
      networkManager.off(MessageType.ERROR, this.onError);
    });
  }

  private transitionTo(sceneKey: string): void {
    if (this.transitioning) {
      return;
    }

    this.transitioning = true;
    this.scene.start(sceneKey);
  }

  private drawBackdrop(): void {
    const g = this.add.graphics();
    const w = this.cameras.main.width;
    const h = this.cameras.main.height;

    g.fillGradientStyle(0x122331, 0x17314a, 0x274f66, 0x274f66, 1);
    g.fillRect(0, 0, w, h);

    for (let i = 0; i < 24; i++) {
      const x = Math.random() * w;
      const y = Math.random() * h;
      const r = 24 + Math.random() * 120;
      g.fillStyle(i % 2 === 0 ? 0xffd08a : 0x8bd3ff, 0.07);
      g.fillCircle(x, y, r);
    }
  }

  private createActionButton(
    x: number,
    y: number,
    width: number,
    height: number,
    color: number,
    label: string,
    onClick: () => void | Promise<void>
  ): void {
    const button = this.add.rectangle(x, y, width, height, color, 0.95).setOrigin(0, 0);
    button.setStrokeStyle(2, 0xffffff, 0.35);
    button.setInteractive({ useHandCursor: true });

    const text = this.add
      .text(x + width / 2, y + height / 2, label, {
        fontFamily: 'Trebuchet MS, Verdana, sans-serif',
        fontSize: '18px',
        color: '#f7fcff',
      })
      .setOrigin(0.5);

    button.on('pointerover', () => {
      button.setScale(1.01);
      text.setScale(1.01);
    });

    button.on('pointerout', () => {
      button.setScale(1);
      text.setScale(1);
    });

    button.on('pointerdown', () => {
      onClick();
    });
  }

  private async connectIfNeeded(): Promise<boolean> {
    if (networkManager.isConnected()) {
      return true;
    }

    try {
      await networkManager.connect();
      return true;
    } catch {
      this.statusText.setText('Unable to connect to server.');
      return false;
    }
  }

  private readPlayerName(): string {
    const input = this.nameInput.node as HTMLInputElement;
    const value = input?.value?.trim();
    if (!value) {
      const generated = `Player_${Math.floor(Math.random() * 9999)}`;
      input.value = generated;
      return generated;
    }

    return value.slice(0, 20);
  }

  private promptRoomCode(): string | null {
    const input = window.prompt('Enter room code');
    if (input === null) {
      return null;
    }

    return input.trim().toUpperCase().slice(0, 8);
  }
}
