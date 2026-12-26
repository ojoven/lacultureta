/**
 * An event is for children when a source labels it so, or when its text says so in either language.
 * The agenda, the map, the MCP server and the notifications all use this rule.
 */
export const familyAudienceSql="(EXISTS(SELECT 1 FROM event_family_labels label WHERE label.event_id=e.id AND label.family=1) OR EXISTS(SELECT 1 FROM event_translations family WHERE family.event_id=e.id AND family_audience(family.title,family.description)=1))";
