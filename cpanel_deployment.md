# Deploying Laughingfox on cPanel

To get your bot online on a cPanel server and connect it via QR code, follow these steps:

## Prerequisites
- cPanel access with **SSH/Terminal** enabled.
- Node.js version 18 or higher (check with `node -v`).

## Steps to Deploy

1.  **Upload Files**: Upload your project files to the server (via File Manager or Git).
2.  **Open Terminal**: Go to the "Terminal" icon in cPanel.
3.  **Navigate to Project**: Use `cd` to enter your project directory.
    ```bash
    cd path/to/laughingfox
    ```
4.  **Install Dependencies**:
    ```bash
    npm install
    ```
5.  **Prepare for New Login**: If you want to connect a new number or re-scan, you should clear the previous session:
    ```bash
    rm -rf cache/auth_info_baileys
    ```
6.  **Start the Bot**: Run the following command to see the QR code:
    ```bash
    npm start
    ```
    Wait for the QR code to appear in the terminal and scan it with your WhatsApp (Linked Devices > Link a Device).

## Keeping the Bot Online
The standard `npm start` command will stop when you close the terminal. To keep it running 24/7, you should use a process manager like **PM2** (if available on your cPanel) or the **Node.js Selector** in cPanel.

### Using PM2 (Recommended)
If PM2 is installed:
```bash
pm2 start index.js --name "laughingfox"
pm2 save
```

### Using cPanel Node.js Selector
1.  Search for "Setup Node.js App" in cPanel.
2.  Click "Create Application".
3.  Select Node.js version (18+).
4.  Set "Application root" to your folder.
5.  Set "Application startup file" to [index.js](file:///c:/Users/sulph/laughingfox/index.js).
6.  Click "Create" and then "Run JS script" (select [start](file:///c:/Users/sulph/laughingfox/index.js#17-36)).

> [!TIP]
> If the QR code looks distorted in the terminal, try expanding your terminal window before running the command.
