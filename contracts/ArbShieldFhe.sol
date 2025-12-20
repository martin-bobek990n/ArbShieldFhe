pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract ArbShieldFhe is ZamaEthereumConfig {
    
    struct ArbInstruction {
        string instructionId;          
        euint32 encryptedPath;         
        uint256 publicValue1;          
        uint256 publicValue2;          
        address creator;               
        uint256 timestamp;             
        bool isVerified;               
    }
    
    mapping(string => ArbInstruction) public arbInstructions;
    string[] public instructionIds;
    
    event ArbInstructionCreated(string indexed instructionId, address indexed creator);
    event ArbInstructionVerified(string indexed instructionId);
    
    constructor() ZamaEthereumConfig() {
    }
    
    function createArbInstruction(
        string calldata instructionId,
        externalEuint32 encryptedPath,
        bytes calldata inputProof,
        uint256 publicValue1,
        uint256 publicValue2
    ) external {
        require(bytes(arbInstructions[instructionId].instructionId).length == 0, "Instruction already exists");
        
        require(FHE.isInitialized(FHE.fromExternal(encryptedPath, inputProof)), "Invalid encrypted input");
        
        arbInstructions[instructionId] = ArbInstruction({
            instructionId: instructionId,
            encryptedPath: FHE.fromExternal(encryptedPath, inputProof),
            publicValue1: publicValue1,
            publicValue2: publicValue2,
            creator: msg.sender,
            timestamp: block.timestamp,
            isVerified: false
        });
        
        FHE.allowThis(arbInstructions[instructionId].encryptedPath);
        FHE.makePubliclyDecryptable(arbInstructions[instructionId].encryptedPath);
        
        instructionIds.push(instructionId);
        emit ArbInstructionCreated(instructionId, msg.sender);
    }
    
    function verifyArbInstruction(
        string calldata instructionId, 
        bytes memory decryptionProof
    ) external {
        require(bytes(arbInstructions[instructionId].instructionId).length > 0, "Instruction does not exist");
        require(!arbInstructions[instructionId].isVerified, "Instruction already verified");
        
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(arbInstructions[instructionId].encryptedPath);
        
        FHE.checkSignatures(cts, "", decryptionProof);
        
        arbInstructions[instructionId].isVerified = true;
        emit ArbInstructionVerified(instructionId);
    }
    
    function getEncryptedPath(string calldata instructionId) external view returns (euint32) {
        require(bytes(arbInstructions[instructionId].instructionId).length > 0, "Instruction does not exist");
        return arbInstructions[instructionId].encryptedPath;
    }
    
    function getArbInstruction(string calldata instructionId) external view returns (
        uint256 publicValue1,
        uint256 publicValue2,
        address creator,
        uint256 timestamp,
        bool isVerified
    ) {
        require(bytes(arbInstructions[instructionId].instructionId).length > 0, "Instruction does not exist");
        ArbInstruction storage instruction = arbInstructions[instructionId];
        
        return (
            instruction.publicValue1,
            instruction.publicValue2,
            instruction.creator,
            instruction.timestamp,
            instruction.isVerified
        );
    }
    
    function getAllInstructionIds() external view returns (string[] memory) {
        return instructionIds;
    }
    
    function isAvailable() public pure returns (bool) {
        return true;
    }
}