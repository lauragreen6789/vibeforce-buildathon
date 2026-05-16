/**
 * Aura-enabled controller for the Lead Routing dashboard LWC.
 */
public with sharing class LeadRoutingController {
    /**
     * Returns routed leads for initial wire load.
     * @return Up to fifty routed leads ordered by created date.
     */
    @AuraEnabled(cacheable=true)
    public static List<Lead> getRoutedLeads() {
        return [
            SELECT Id, Name, Company, Routing_Region__c, Routing_Status__c, Phone
            FROM Lead
            WHERE Routing_Status__c = 'Routed'
            WITH SECURITY_ENFORCED
            ORDER BY CreatedDate DESC
            LIMIT 50
        ];
    }

    /**
     * Returns routed leads after an explicit refresh action.
     * @return Up to fifty routed leads ordered by created date.
     */
    @AuraEnabled
    public static List<Lead> refreshLeads() {
        return [
            SELECT Id, Name, Company, Routing_Region__c, Routing_Status__c, Phone
            FROM Lead
            WHERE Routing_Status__c = 'Routed'
            WITH SECURITY_ENFORCED
            ORDER BY CreatedDate DESC
            LIMIT 50
        ];
    }
}
