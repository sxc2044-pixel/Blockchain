// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

contract Policy {
    // Internal demo policy, durations in seconds
    function limit(uint8 level) public pure returns(uint256) {
        require(level >= 1 && level <= 3, "level");
        return level == 1 ? 365 days : level == 2 ? 90 days : 30 days;
    }
    function validate(uint8 level,uint8 purpose,uint64 ttl,bool authorized) external pure {
        require(purpose >= 1 && purpose <= 3, "purpose");
        require(authorized, "authorization");
        require(ttl >= 1 days && ttl <= limit(level), "duration");
        require(level != 3 || purpose != 3, "restricted analysis");
    }
}

contract Ledger {
    enum State {Missing, Pending, Approved, Rejected, Revoked, Expired}
    struct Record {
        bytes32 commitment;
        address owner;
        uint64 created;
        uint64 expires;
        uint8 level;
        uint8 purpose;
        State state;
    }
    Policy public immutable policy;
    address public immutable writer;
    address public immutable reviewer;
    address public immutable auditor;
    uint256 public count;
    mapping(uint256 => Record) public records;
    mapping(bytes32 => uint256) public lookup;
    event Trace(uint256 indexed id, address indexed actor, uint8 action, uint8 reason, uint256 time);
    constructor(address review, address audit) {
        require(review != audit && review != msg.sender && audit != msg.sender &&
                review != address(0) && audit != address(0), "roles");
        writer = msg.sender;
        reviewer = review;
        auditor = audit;
        policy = new Policy();
    }
    function register(bytes32 commitment,uint8 level,uint8 purpose,uint64 ttl,bool authorized) external {
        require(msg.sender == writer, "writer");
        require(commitment != 0 && lookup[commitment] == 0, "commitment");
        policy.validate(level,purpose,ttl,authorized);
        uint256 id = ++count;
        lookup[commitment] = id;
        records[id] = Record(commitment,msg.sender,uint64(block.timestamp),uint64(block.timestamp)+ttl,level,purpose,State.Pending);
        emit Trace(id,msg.sender,1,0,block.timestamp);
    }
    function status(uint256 id) public view returns(State) {
        Record storage r = records[id];
        if ((r.state == State.Pending || r.state == State.Approved) && block.timestamp >= r.expires)
            return State.Expired;
        return r.state;
    }
    function decide(uint256 id,bool approve,uint8 reason) external {
        require(msg.sender == reviewer, "reviewer");
        require(status(id) == State.Pending, "pending");
        require(approve ? reason == 0 : reason >= 1 && reason <= 3, "reason");
        records[id].state = approve ? State.Approved : State.Rejected;
        emit Trace(id,msg.sender,approve ? 2 : 3,reason,block.timestamp);
    }
    function revoke(uint256 id,uint8 reason) external {
        require(msg.sender == reviewer, "reviewer");
        require(status(id) == State.Approved, "approved");
        require(reason >= 1 && reason <= 3, "reason");
        records[id].state = State.Revoked;
        emit Trace(id,msg.sender,4,reason,block.timestamp);
    }
    function inspect(uint256 id,bytes32 candidate) external {
        require(msg.sender == auditor, "auditor");
        require(status(id) != State.Missing, "missing");
        emit Trace(id,msg.sender,candidate == records[id].commitment ? 5 : 6,uint8(status(id)),block.timestamp);
    }
}
