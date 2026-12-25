/** You can't send money to your own wallet. Used everywhere a recipient is chosen. */
export const SELF_MESSAGE = "That’s your own wallet. You can’t send money to yourself.";
export const SELF_REQUEST_MESSAGE = "That’s your own request link. Share it with the person who will pay you.";
export const isSelf = (a?: string | null, me?: string | null) => !!a && !!me && a.toLowerCase() === me.toLowerCase();
