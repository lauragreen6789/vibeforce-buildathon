/**
 * Seeds deterministic demo leads for the Lead Routing buildathon exercise.
 */
public with sharing class LeadRoutingSeed {
    /**
     * Removes existing leads and inserts six region-tagged demo records.
     */
    public static void seedDemoLeads() {
        List<Lead> existing = [SELECT Id FROM Lead WITH USER_MODE LIMIT 10000];
        if (!existing.isEmpty()) {
            Database.delete(existing, AccessLevel.USER_MODE);
        }

        Database.insert(
            new List<Lead>{
                new Lead(
                    FirstName = 'Sarah',
                    LastName = 'Johnson',
                    Company = 'TechCorp NY',
                    Routing_Region__c = 'USA_East',
                    Status = 'Open - Not Contacted',
                    LeadSource = 'Web'
                ),
                new Lead(
                    FirstName = 'Marcus',
                    LastName = 'Williams',
                    Company = 'Midwest Solutions',
                    Routing_Region__c = 'USA_Central',
                    Status = 'Open - Not Contacted',
                    LeadSource = 'Web'
                ),
                new Lead(
                    FirstName = 'Elena',
                    LastName = 'Rodriguez',
                    Company = 'Pacific Ventures',
                    Routing_Region__c = 'USA_West',
                    Status = 'Open - Not Contacted',
                    LeadSource = 'Web'
                ),
                new Lead(
                    FirstName = 'James',
                    LastName = 'Chen',
                    Company = 'Global Partners',
                    Routing_Region__c = 'International',
                    Status = 'Open - Not Contacted',
                    LeadSource = 'Web'
                ),
                new Lead(
                    FirstName = 'Priya',
                    LastName = 'Patel',
                    Company = 'East Coast Media',
                    Routing_Region__c = 'USA_East',
                    Status = 'Open - Not Contacted',
                    LeadSource = 'Web'
                ),
                new Lead(
                    FirstName = 'David',
                    LastName = 'Kim',
                    Company = 'Central Tech Hub',
                    Routing_Region__c = 'USA_Central',
                    Status = 'Open - Not Contacted',
                    LeadSource = 'Web'
                )
            },
            AccessLevel.USER_MODE
        );
    }
}
