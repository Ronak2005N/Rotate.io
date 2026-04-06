import Phaser from 'phaser';
import {
  GameMode,
  MessageType,
  RoomPlayerSummary,
  RoomState,
  RoomUpdateMessage,
} from '../../../shared';
import { networkManager } from '../network/session';

export class LobbyScene extends Phaser.Scene {
  private roomState: RoomState | null = null;

  private roomInfoText!: Phaser.GameObjects.Text;
  private playerListText!: Phaser.GameObjects.Text;
  private settingsText!: Phaser.GameObjects.Text;
  private statusText!: Phaser.GameObjects.Text;

  private readyButton!: Phaser.GameObjects.Rectangle;
  private readyButtonLabel!: Phaser.GameObjects.Text;
  private startButton!: Phaser.GameObjects.Rectangle;
  private startButtonLabel!: Phaser.GameObjects.Text;

  private readonly onRoomUpdate = (message: any) => {
    const room = (message as RoomUpdateMessage).room;
    this.roomState = room;

    if (room.phase === 'in_game') {
      this.scene.start('GameScene');
      return;
    }

    if (room.phase === 'match_end') {
      this.scene.start('EndScreenScene');
      return;
    }

    this.refreshUI();
  };

  private readonly onError = (message: any) => {
    this.statusText.setText((message as { message: string }).message || 'Request failed.');
  };

  constructor() {
    super({ key: 'LobbyScene' });
  }

  public create(): void {
    this.drawBackdrop();

    this.add
      .text(40, 28, 'Waiting Room', {
        fontFamily: 'Georgia, Times New Roman, serif',
        fontSize: '52px',
        color: '#f5e7cf',
        stroke: '#081228',
        strokeThickness: 5,
      })
      .setOrigin(0, 0);

    this.roomInfoText = this.add
      .text(42, 100, '', {
        fontFamily: 'Trebuchet MS, Verdana, sans-serif',
        fontSize: '20px',
        color: '#d8f2ff',
      })
      .setOrigin(0, 0);

    this.playerListText = this.add
      .text(42, 150, '', {
        fontFamily: 'Trebuchet MS, Verdana, sans-serif',
        fontSize: '18px',
        color: '#ffffff',
        lineSpacing: 6,
      })
      .setOrigin(0, 0);

    this.settingsText = this.add
      .text(520, 150, '', {
        fontFamily: 'Trebuchet MS, Verdana, sans-serif',
        fontSize: '18px',
        color: '#ffe6c2',
        lineSpacing: 6,
      })
      .setOrigin(0, 0);

    this.statusText = this.add
      .text(42, 560, '', {
        fontFamily: 'Trebuchet MS, Verdana, sans-serif',
        fontSize: '18px',
        color: '#ffd2a8',
      })
      .setOrigin(0, 0);

    this.readyButton = this.add.rectangle(42, 610, 220, 54, 0x1a7f61, 0.95).setOrigin(0, 0);
    this.readyButton.setInteractive({ useHandCursor: true });
    this.readyButtonLabel = this.add
      .text(152, 637, 'Ready', {
        fontFamily: 'Trebuchet MS, Verdana, sans-serif',
        fontSize: '22px',
        color: '#ffffff',
      })
      .setOrigin(0.5);

    this.startButton = this.add.rectangle(278, 610, 220, 54, 0x0d4f75, 0.95).setOrigin(0, 0);
    this.startButton.setInteractive({ useHandCursor: true });
    this.startButtonLabel = this.add
      .text(388, 637, 'Start Match', {
        fontFamily: 'Trebuchet MS, Verdana, sans-serif',
        fontSize: '22px',
        color: '#ffffff',
      })
      .setOrigin(0.5);

    this.createSettingsControls();

    this.readyButton.on('pointerdown', () => this.toggleReady());
    this.startButton.on('pointerdown', () => {
      networkManager.startMatch();
    });

    networkManager.on(MessageType.ROOM_UPDATE, this.onRoomUpdate);
    networkManager.on(MessageType.ERROR, this.onError);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      networkManager.off(MessageType.ROOM_UPDATE, this.onRoomUpdate);
      networkManager.off(MessageType.ERROR, this.onError);
    });

    this.roomState = networkManager.getLatestRoomState();
    this.refreshUI();
  }

  private drawBackdrop(): void {
    const g = this.add.graphics();
    const w = this.cameras.main.width;
    const h = this.cameras.main.height;

    g.fillGradientStyle(0x101d2e, 0x182c43, 0x224867, 0x224867, 1);
    g.fillRect(0, 0, w, h);

    for (let i = 0; i < 20; i++) {
      const x = 60 + Math.random() * (w - 120);
      const y = 40 + Math.random() * (h - 80);
      g.fillStyle(i % 2 === 0 ? 0x89d1f4 : 0xffcc88, 0.06);
      g.fillEllipse(x, y, 180 + Math.random() * 160, 80 + Math.random() * 90);
    }
  }

  private createSettingsControls(): void {
    this.createMiniButton(520, 344, '-', () => this.adjustMatchTime(-1));
    this.createMiniButton(610, 344, '+', () => this.adjustMatchTime(1));

    this.createMiniButton(520, 408, '-', () => this.adjustKillLimit(-5));
    this.createMiniButton(610, 408, '+', () => this.adjustKillLimit(5));

    this.createMiniButton(520, 472, 'Mode', () => this.toggleMode(), 130);
    this.createMiniButton(664, 472, 'Bots', () => this.toggleBotFill(), 130);
  }

  private createMiniButton(
    x: number,
    y: number,
    label: string,
    onClick: () => void,
    width: number = 72
  ): void {
    const button = this.add.rectangle(x, y, width, 46, 0x2f556d, 0.95).setOrigin(0, 0);
    button.setStrokeStyle(1, 0xffffff, 0.25);
    button.setInteractive({ useHandCursor: true });

    const text = this.add
      .text(x + width / 2, y + 23, label, {
        fontFamily: 'Trebuchet MS, Verdana, sans-serif',
        fontSize: width > 80 ? '16px' : '24px',
        color: '#ffffff',
      })
      .setOrigin(0.5);

    button.on('pointerdown', () => onClick());

    button.on('pointerover', () => {
      button.setScale(1.03);
      text.setScale(1.03);
    });
    button.on('pointerout', () => {
      button.setScale(1);
      text.setScale(1);
    });
  }

  private refreshUI(): void {
    if (!this.roomState) {
      this.roomInfoText.setText('Waiting for room data...');
      this.playerListText.setText('');
      this.settingsText.setText('');
      return;
    }

    const room = this.roomState;
    const localId = networkManager.getPlayerId();
    const localPlayer = room.players.find((player) => player.id === localId);
    const isHost = localId === room.hostId;

    const hostPlayer = room.players.find((p) => p.id === room.hostId);
    this.roomInfoText.setText(
      `Room Code: ${room.roomId}   Host: ${hostPlayer?.name || 'Unknown'}   Players: ${room.players.length}/${room.settings.maxPlayers}`
    );

    const playerLines = ['Players'];
    for (const player of room.players) {
      playerLines.push(this.renderPlayerLine(player));
    }
    this.playerListText.setText(playerLines.join('\n'));

    const modeLabel = room.settings.gameMode === GameMode.UNLIMITED ? 'Unlimited' : 'Normal';
    this.settingsText.setText(
      [
        'Host Settings',
        `Match Time: ${room.settings.matchTimeMinutes} min`,
        `Kill Limit: ${room.settings.killLimit}`,
        `Game Mode: ${modeLabel}`,
        `Fill Bots: ${room.settings.fillWithBots ? 'ON' : 'OFF'}`,
        '',
        isHost ? 'You are host. Configure and start the match.' : 'Waiting for host to start the match.',
      ].join('\n')
    );

    if (isHost) {
      this.readyButton.setFillStyle(0x355464);
      this.readyButtonLabel.setText('Host');
      this.startButton.setFillStyle(0x0d4f75);
      this.startButtonLabel.setText('Start Match');
      this.startButton.setVisible(true);
      this.startButtonLabel.setVisible(true);
    } else {
      const ready = !!localPlayer?.isReady;
      this.readyButton.setFillStyle(ready ? 0x86601b : 0x1a7f61);
      this.readyButtonLabel.setText(ready ? 'Unready' : 'Ready');
      this.startButton.setVisible(false);
      this.startButtonLabel.setVisible(false);
    }

    this.statusText.setText(room.phase === 'lobby' ? 'Waiting room active. Mark ready and wait for host.' : '');
  }

  private renderPlayerLine(player: RoomPlayerSummary): string {
    const tagHost = player.isHost ? ' [HOST]' : '';
    const tagBot = player.isBot ? ' [BOT]' : '';
    const status = player.status === 'ready' ? 'READY' : player.status === 'in_game' ? 'INGAME' : 'WAITING';
    return `${player.name}${tagHost}${tagBot} - ${status} - ${player.kills}K/${player.deaths}D`;
  }

  private toggleReady(): void {
    if (!this.roomState) {
      return;
    }

    const localId = networkManager.getPlayerId();
    if (!localId || localId === this.roomState.hostId) {
      return;
    }

    const local = this.roomState.players.find((player) => player.id === localId);
    const nextReady = !(local?.isReady ?? false);
    networkManager.setReady(nextReady);
  }

  private adjustMatchTime(delta: number): void {
    if (!this.canEditSettings()) {
      return;
    }

    const current = this.roomState!.settings.matchTimeMinutes;
    const next = Phaser.Math.Clamp(current + delta, 5, 10);
    networkManager.updateRoomSettings({ matchTimeMinutes: next });
  }

  private adjustKillLimit(delta: number): void {
    if (!this.canEditSettings()) {
      return;
    }

    const current = this.roomState!.settings.killLimit;
    const next = Phaser.Math.Clamp(current + delta, 5, 100);
    networkManager.updateRoomSettings({ killLimit: next });
  }

  private toggleMode(): void {
    if (!this.canEditSettings()) {
      return;
    }

    const nextMode =
      this.roomState!.settings.gameMode === GameMode.NORMAL ? GameMode.UNLIMITED : GameMode.NORMAL;
    networkManager.updateRoomSettings({ gameMode: nextMode });
  }

  private toggleBotFill(): void {
    if (!this.canEditSettings()) {
      return;
    }

    networkManager.updateRoomSettings({
      fillWithBots: !this.roomState!.settings.fillWithBots,
    });
  }

  private canEditSettings(): boolean {
    if (!this.roomState) {
      return false;
    }

    return networkManager.getPlayerId() === this.roomState.hostId;
  }
}
