import * as aiAgentService from "../../services/aiAgentService";
import shopSqlRepository, {
  dedupeById,
  getId,
} from "../../storage/shopSqlRepository";

export function createVoiceActions(store) {
  const requireSession = () => {
    const { token, shopId } = store.getSession();
    return { token, shopId };
  };

  const loadVoiceConversations = async ({ forceRefresh = false } = {}) => {
    const { token, shopId } = requireSession();
    if (!token || !shopId) return [];

    if (!forceRefresh && store.hydratedSections.has("voice_conversations")) {
      const res = await shopSqlRepository.queryVoiceConversations(shopId, {
        limit: 50,
      });
      return res.items || [];
    }

    return store.runOnce(`voice:${shopId}:${forceRefresh}`, async () => {
      try {
        const list = await aiAgentService.listAgentConversations(token);
        const items = dedupeById(Array.isArray(list) ? list : []);
        await shopSqlRepository.replaceVoiceConversations(shopId, items, {
          count: items.length,
        });
        store.hydratedSections.add("voice_conversations");
        store.setSlice("voice", { conversations: items, loading: false, error: "" });
        return items;
      } catch (err) {
        const cached = await shopSqlRepository.queryVoiceConversations(shopId, {
          limit: 50,
        });
        store.setSlice("voice", {
          conversations: cached.items || [],
          loading: false,
          error: err?.message || "",
        });
        return cached.items || [];
      }
    });
  };

  const archiveVoiceConversation = async (conversationId) => {
    const { token, shopId } = requireSession();
    const res = await aiAgentService.archiveAgentConversation(
      token,
      conversationId,
    );
    if (shopId) {
      await shopSqlRepository.deleteVoiceConversations(shopId, [conversationId]);
      store.detailLru.delete(`detail:voice:${conversationId}`);
      store.hydratedDetails.delete(`detail:voice:${conversationId}`);
      await shopSqlRepository.deleteSnapshotsByPrefix(
        shopId,
        `detail:voice:${conversationId}`,
      );
      store.setSlice("voice", (prev) => ({
        ...prev,
        conversations: prev.conversations.filter(
          (c) => getId(c) !== String(conversationId),
        ),
      }));
    }
    return res;
  };

  const getAgentConversation = async (conversationId, { forceRefresh = false } = {}) => {
    const { token, shopId } = requireSession();
    if (!token || !shopId || !conversationId) return null;
    const key = `detail:voice:${conversationId}`;
    if (!forceRefresh && store.hydratedDetails.has(key)) {
      const mem = store.detailLru.get(key);
      if (mem) return mem;
      const disk = await shopSqlRepository.getSnapshot(shopId, key);
      if (disk) {
        store.detailLru.set(key, disk);
        return disk;
      }
    }
    const fresh = await aiAgentService.getAgentConversation(token, conversationId);
    if (fresh) {
      store.detailLru.set(key, fresh);
      store.hydratedDetails.add(key);
      await shopSqlRepository.putSnapshot(shopId, key, "detail", fresh);
    }
    return fresh;
  };

  return {
    loadVoiceConversations,
    archiveVoiceConversation,
    getAgentConversation,
  };
}
