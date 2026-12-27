'use server';

import { createClient } from '@/utils/supabase/server';
import { authorizeMessageNotification } from '@/utils/emailSecurity';
import {
    sendMessageNotificationEmail,
    userSharesConversationOrRental,
} from '@/utils/emailNotifications';

export async function sendNewMessageEmail({ recipientId, rentalId }) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    return { error: 'Unauthorized' };
  }

  const isParticipant = recipientId
    ? await userSharesConversationOrRental(supabase, user.id, recipientId)
    : false;

  const authz = authorizeMessageNotification({
    user,
    recipientId,
    isParticipant,
  });

  if (!authz.ok) {
    return { error: authz.error };
  }

  const result = await sendMessageNotificationEmail({
    supabase,
    user,
    recipientId,
    rentalId,
  });

  if (!result.success) {
    return { error: result.error };
  }

  return { success: true };
}
