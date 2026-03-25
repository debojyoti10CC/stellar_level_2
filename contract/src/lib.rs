#![no_std]
use soroban_sdk::{
    contract, contractimpl, contracttype, symbol_short, token, Address, Env, Map, Vec,
};

#[contracttype]
#[derive(Clone)]
pub struct Group {
    pub members: Vec<Address>,
    pub balances: Map<Address, i128>,
}

#[contract]
pub struct SplitPayContract;

#[contractimpl]
impl SplitPayContract {
    pub fn create_group(env: Env, creator: Address) -> u32 {
        creator.require_auth();
        let mut group_id: u32 = env.storage().instance().get(&symbol_short!("next_id")).unwrap_or(1);
        
        let mut members = Vec::new(&env);
        members.push_back(creator.clone());
        let mut balances = Map::new(&env);
        balances.set(creator.clone(), 0);
        
        let group = Group { members, balances };
        env.storage().persistent().set(&group_id, &group);
        
        env.storage().instance().set(&symbol_short!("next_id"), &(group_id + 1));
        
        env.events().publish(
            (symbol_short!("Created"), group_id),
            creator
        );
        
        group_id
    }

    pub fn join_group(env: Env, group_id: u32, member: Address) {
        member.require_auth();
        let mut group: Group = env.storage().persistent().get(&group_id).unwrap_or_else(|| panic!("Group not found"));
        
        if !group.balances.contains_key(member.clone()) {
            group.members.push_back(member.clone());
            group.balances.set(member.clone(), 0);
            env.storage().persistent().set(&group_id, &group);
        }
    }

    pub fn add_expense(
        env: Env,
        group_id: u32,
        payer: Address,
        amount: i128,
        participants: Vec<Address>,
    ) {
        payer.require_auth();
        let mut group: Group = env.storage().persistent().get(&group_id).unwrap_or_else(|| panic!("Group not found"));
        
        let num_participants = participants.len() as i128;
        if num_participants == 0 {
            panic!("No participants");
        }
        
        let split_amount = amount / num_participants;
        let mut remainder = amount % num_participants;
        
        // Temporarily store how much the payer contributed
        let mut payer_balance = group.balances.get(payer.clone()).unwrap_or(0);
        payer_balance += amount;
        group.balances.set(payer.clone(), payer_balance);
        
        // Deduct split amount from all participants
        for p in participants.iter() {
            let mut p_balance = group.balances.get(p.clone()).unwrap_or(0);
            p_balance -= split_amount;
            if remainder > 0 {
                p_balance -= 1;
                remainder -= 1;
            }
            group.balances.set(p, p_balance);
        }
        
        env.storage().persistent().set(&group_id, &group);
        
        env.events().publish((symbol_short!("ExpAdded"), group_id, payer), amount);
    }

    pub fn settle_payment(
        env: Env,
        group_id: u32,
        from: Address,
        to: Address,
        amount: i128,
        token_id: Address,
    ) {
        from.require_auth();
        let mut group: Group = env.storage().persistent().get(&group_id).unwrap_or_else(|| panic!("Group not found"));
        
        let token = token::Client::new(&env, &token_id);
        token.transfer(&from, &to, &amount);
        
        let mut from_balance = group.balances.get(from.clone()).unwrap_or(0);
        let mut to_balance = group.balances.get(to.clone()).unwrap_or(0);
        
        from_balance += amount;
        to_balance -= amount;
        
        group.balances.set(from.clone(), from_balance);
        group.balances.set(to.clone(), to_balance);
        
        env.storage().persistent().set(&group_id, &group);
        
        // Event matches expected
        env.events().publish((symbol_short!("Settled"), group_id, from.clone()), (to, amount));
    }

    pub fn get_balances(env: Env, group_id: u32) -> Map<Address, i128> {
        let group: Group = env.storage().persistent().get(&group_id).unwrap_or_else(|| panic!("Group not found"));
        group.balances
    }
    
    pub fn get_members(env: Env, group_id: u32) -> Vec<Address> {
        let group: Group = env.storage().persistent().get(&group_id).unwrap_or_else(|| panic!("Group not found"));
        group.members
    }
}
