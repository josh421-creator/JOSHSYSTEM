async function handler({
    args,
    event,
    sock,
    senderID,
    threadID,
    commandName,
    bot,
    message,
    font,
    proto,
    dataCache,
    saveTable,
    getTable,
    getUserData,
    getGroupData,
    setgroupBanned,
    setuserBanned,
    admins
}) {
    try {
        const { config, cooldowns } = global.client;
        const command =
            (await global.client.commands.get(commandName.toLowerCase())) ||
            (await global.client.aliases.get(commandName.toLowerCase()));

        const now = Date.now();
        const cooldownKey = `${senderID}_${commandName.toLowerCase()}`;
        const cooldownTime = command.config.cooldown || 0;
        const cooldownExpiration = cooldowns[cooldownKey] || 0;
        const secondsLeft = Math.ceil((cooldownExpiration - now) / 1000);

        if (cooldownExpiration && now < cooldownExpiration) {
            return message.send(
                `❌ | Please wait ${secondsLeft}s to use this command!`
            );
        }
        cooldowns[cooldownKey] = now + cooldownTime * 1000;

        const role = command.config?.role || 0;
        
        const cleanSender = senderID.replace("@lid", "").split(":")[0].split("@")[0];

        if (role === 1 || role === 3) {
            const adminList = role === 3 ? global.client.config.admins : admins;
            if (!adminList.includes(cleanSender) && !event.key.fromMe) {
                return message.reply(
                    `❌ | the command that you are using can only be used by ${role === 3 ? "super admins" : "bot admins"}`
                );
            }
        }

        if (threadID.endsWith("@g.us")) {
            if (role === 2) {
                const metadata = await sock.groupMetadata(threadID);
                const groupAdmins = metadata.participants
                    .filter(ad => ad.admin !== null)
                    .map(uid => uid.id.replace("@lid", "").split(":")[0].split("@")[0]);

                if (!groupAdmins.includes(cleanSender) && !admins.includes(cleanSender)) {
                    return message.reply(
                        "❌ | the command that you are using can only be used by group admins"
                    );
                }
            }
        } else if (role === 2) {
            return message.reply("❌ | this command can only be used in groups!");
        }

        if (command?.onLoad) {
            await command.onLoad({
                sock,
                event,
                args,
                threadID,
                senderID,
                font,
                commandName,
                message,
                bot,
                proto,
                dataCache,
                saveTable,
                getTable,
                getUserData,
                getGroupData,
                setuserBanned,
                setgroupBanned
            });
        }

        return await command.onRun({
            sock,
            event,
            args,
            threadID,
            senderID,
            font,
            commandName,
            message,
            bot,
            proto,
            dataCache,
            saveTable,
            getTable,
            getUserData,
            getGroupData,
            setuserBanned,
            setgroupBanned
        });
    } catch (e) {
        message.reply(
            `❌ | an error occured while executing the command: ${e.message}`
        );
        throw new Error(e);
    }
}

export default handler;
