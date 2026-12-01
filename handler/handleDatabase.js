import db, {
  saveTable,
  getUserData,
  setUserBanned,
  setGroupBanned,
} from "../utils/data.js";

const updateUserData = async (data) => {
  await saveTable("userData", [data]);
};

const updateGroupData = async (data) => {
  await saveTable("groupData", [data]);
};

const handleDatabase = async ({ threadID, senderID, sock, event }) => {
  try {
    let userData = await getUserData(senderID);
    
    userData.name = userData.name || event.pushName || "Unknown";
    userData.msgCount = (userData.msgCount || 0) + 1;
    await updateUserData(userData);

    if (threadID.endsWith("@g.us")) {
      const groupData = await db.getGroupData(threadID);

      if (!groupData.name) {
        const groupInfo = await sock.groupMetadata(threadID);
        groupData.name = groupInfo?.subject || "Unknown Group";
      }

      const groupExtras = groupData.data && typeof groupData.data === "object" ? groupData.data : {};
      groupData.data = {
        ...groupExtras,
        msgCount: (Number(groupExtras.msgCount) || 0) + 1
      };
      await updateGroupData(groupData);
    }
  } catch (e) {
    console.error(`Error in handleDatabase: ${e.message}`);
  }
};

const setuserBannedDirect = async (userId, banned) => {
  await setUserBanned(userId, banned);
};

const setgroupBannedDirect = async (groupId, banned) => {
  await setGroupBanned(groupId, banned);
};

const dataCache = {};

export { 
    setgroupBannedDirect as setgroupBanned, 
    setuserBannedDirect as setuserBanned, 
    handleDatabase, 
    dataCache 
};
export default dataCache;